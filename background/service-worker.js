/**
 * Background Service Worker
 * Central coordinator for the Kalshi EV Extension
 */

import { cacheManager, CACHE_KEYS, DEFAULT_TTL } from './cache-manager.js';
import { kalshiClient } from '../api/kalshi-client.js';
import { oddsApiClient } from '../api/odds-api-client.js';

import { MarketMatcher } from '../utils/market-matcher.js';
import { EVEngine } from '../calculator/ev-engine.js';

const ALARM_NAME = 'odds-api-refresh';
const REFRESH_INTERVAL_MINUTES = 60; // 1 hour
const CACHE_VERSION = 2; // Increment this to force cache clear on update

// Initialize extension
chrome.runtime.onInstalled.addListener(async (details) => {
    console.log('[ServiceWorker] Extension installed/updated:', details.reason);

    // Always clear cached odds data on install/update to prevent stale matches
    // This ensures demo data is refreshed when extension updates
    console.log('[ServiceWorker] Clearing ALL cached data...');
    await chrome.storage.local.clear();
    console.log('[ServiceWorker] Cache cleared. Setting version:', CACHE_VERSION);
    await chrome.storage.local.set({ cacheVersion: CACHE_VERSION });

    // Set up hourly alarm for odds refresh
    await setupAlarm();

    // Load settings and initialize API key
    await loadSettings();

    // Initial data fetch (force refresh on install)
    await refreshOddsData(true);
});

// On startup, check cache version and clear if outdated
chrome.runtime.onStartup.addListener(async () => {
    console.log('[ServiceWorker] Extension starting up');

    // Check if cache version matches
    const result = await chrome.storage.local.get('cacheVersion');
    if (result.cacheVersion !== CACHE_VERSION) {
        console.log('[ServiceWorker] Cache version mismatch, clearing old cache...');
        await chrome.storage.local.clear();
        await chrome.storage.local.set({ cacheVersion: CACHE_VERSION });
    }

    await loadSettings();
});

// Handle alarm for periodic refresh
chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === ALARM_NAME) {
        console.log('[ServiceWorker] Hourly refresh triggered');
        await loadSettings(); // Reload settings in case they changed
        await refreshOddsData(false); // Use cache check for automatic refresh
    }
});

// Handle messages from content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log('[ServiceWorker] Received message:', message.type);

    handleMessage(message, sender)
        .then(response => sendResponse(response))
        .catch(error => sendResponse({ error: error.message }));

    return true; // Keep channel open for async response
});

/**
 * Set up periodic alarm for odds refresh
 */
async function setupAlarm() {
    // Clear existing alarm
    await chrome.alarms.clear(ALARM_NAME);

    // Create new alarm
    chrome.alarms.create(ALARM_NAME, {
        periodInMinutes: REFRESH_INTERVAL_MINUTES
    });

    console.log(`[ServiceWorker] Alarm set for every ${REFRESH_INTERVAL_MINUTES} minutes`);
}

/**
 * Load settings from storage
 */
async function loadSettings() {
    const settings = await cacheManager.get(CACHE_KEYS.SETTINGS);

    if (settings?.oddsApiKey) {
        oddsApiClient.setApiKey(settings.oddsApiKey);
        console.log('[ServiceWorker] The Odds API key loaded:', settings.oddsApiKey.substring(0, 8) + '...');
    } else {
        console.log('[ServiceWorker] No Odds API key - running in demo mode');
        oddsApiClient.setApiKey(null); // Ensure demo mode
    }

    return settings;
}


/**
 * Refresh all cached data
 */
async function refreshData(forceRefresh = false) {
    console.log('[ServiceWorker] Refreshing data... (force:', forceRefresh, ')');

    try {
        // Always reload settings first
        await loadSettings();

        // Fetch odds data
        await refreshOddsData(forceRefresh);

        // Update last refresh timestamp
        await cacheManager.updateLastRefresh('all');

        console.log('[ServiceWorker] Data refresh complete');
        return { success: true };
    } catch (error) {
        console.error('[ServiceWorker] Data refresh failed:', error);
        return { success: false, error: error.message };
    }
}

/**
 * Refresh The Odds API data
 * @param {boolean} forceRefresh - If true, skip cache check
 */
async function refreshOddsData(forceRefresh = false) {
    try {
        // Check if we should refresh (rate limiting) - skip if forcing
        if (!forceRefresh) {
            const isStale = await cacheManager.isStale(CACHE_KEYS.ODDSJAM_ODDS, DEFAULT_TTL);
            if (!isStale) {
                console.log('[ServiceWorker] Odds data is fresh, skipping refresh');
                return;
            }
        }

        console.log('[ServiceWorker] Fetching odds from The Odds API...');
        console.log('[ServiceWorker] Demo mode:', oddsApiClient.isDemoMode());

        // Fetch all sports odds
        const allGames = await oddsApiClient.getAllSportsOdds();
        const processed = oddsApiClient.processOddsData(allGames);

        // Cache the data with TTL
        await cacheManager.set(CACHE_KEYS.ODDSJAM_ODDS, processed, DEFAULT_TTL);
        await cacheManager.updateLastRefresh('odds');

        const remaining = oddsApiClient.getRemainingRequests();
        console.log(`[ServiceWorker] Cached ${processed.length} games. API requests remaining: ${remaining ?? 'unknown (demo mode)'}`);

        return processed;
    } catch (error) {
        console.error('[ServiceWorker] Odds refresh failed:', error);
        throw error;
    }
}

/**
 * Handle incoming messages
 */
async function handleMessage(message, sender) {
    switch (message.type) {
        case 'GET_MARKET_EV':
            return await getMarketEV(message.urlPath, message.ticker, message.forceRefresh);

        case 'GET_CACHE_STATS':
            // Reload settings to get current state
            await loadSettings();
            const stats = await cacheManager.getStats();
            return {
                ...stats,
                remainingRequests: oddsApiClient.getRemainingRequests(),
                demoMode: oddsApiClient.isDemoMode()
            };

        case 'REFRESH_DATA':
            // Force refresh when user clicks the button
            console.log('[ServiceWorker] Manual refresh requested');
            return await refreshData(true); // Force refresh!

        case 'SAVE_SETTINGS':
            return await saveSettings(message.settings);

        case 'GET_SETTINGS':
            return await cacheManager.get(CACHE_KEYS.SETTINGS) || {};

        default:
            return { error: 'Unknown message type' };
    }
}

/**
 * Get EV calculation for a specific market
 */
async function getMarketEV(urlPath, ticker, forceRefresh = false) {
    if (!urlPath && !ticker) {
        return { error: 'No market info provided' };
    }

    console.log(`[ServiceWorker] Calculating EV for: ${urlPath || ticker}, forceRefresh: ${forceRefresh}`);

    try {
        // Fetch Kalshi market data using URL path
        let market;
        if (urlPath) {
            market = await kalshiClient.getMarketFromUrl(urlPath);
        } else {
            market = await kalshiClient.getMarket(ticker);
        }

        const marketPrices = kalshiClient.getMarketPrices(market);

        if (!marketPrices) {
            return { error: 'Could not fetch market data' };
        }

        // Ensure settings are loaded
        await loadSettings();

        // Get odds data - force refresh if requested
        let oddsGames = null;
        let cacheHit = false;

        if (forceRefresh) {
            // User clicked refresh - fetch fresh data
            console.log('[ServiceWorker] Force refresh - fetching fresh odds from API...');
            await refreshOddsData(true);  // Force refresh from API
            oddsGames = await cacheManager.get(CACHE_KEYS.ODDSJAM_ODDS);
        } else {
            // Normal load - use cache if available
            oddsGames = await cacheManager.get(CACHE_KEYS.ODDSJAM_ODDS);
            cacheHit = oddsGames && oddsGames.length > 0;

            if (!cacheHit) {
                console.log('[ServiceWorker] No cached odds, fetching fresh data...');
                await refreshOddsData(true);
                oddsGames = await cacheManager.get(CACHE_KEYS.ODDSJAM_ODDS);
            }
        }

        console.log('[ServiceWorker] Odds games available:', oddsGames?.length || 0);

        // Find matching game in odds data (using Fuzzy matching)
        const match = await MarketMatcher.findMatchWithFuzzy(marketPrices, oddsGames || []);

        // Log if Fuzzy match was used
        if (match.matchSource === 'fuzzy') {
            console.log('[ServiceWorker] Match found via Fuzzy:', match.reasoning);
        }

        // Calculate EV
        const analysis = EVEngine.analyzeMarket(marketPrices, match);

        return {
            success: true,
            ticker: ticker || marketPrices.ticker,
            market: marketPrices,
            analysis,
            cacheHit: !!oddsGames,
            demoMode: oddsApiClient.isDemoMode(),
            remainingRequests: oddsApiClient.getRemainingRequests()
        };
    } catch (error) {
        console.error(`[ServiceWorker] EV calculation failed:`, error);
        return { error: error.message };
    }
}

/**
 * Save extension settings
 */
async function saveSettings(settings) {
    try {
        console.log('[ServiceWorker] Saving settings...');
        await cacheManager.set(CACHE_KEYS.SETTINGS, settings);

        // Update API client with new API key
        if (settings.oddsApiKey) {
            oddsApiClient.setApiKey(settings.oddsApiKey);
            console.log('[ServiceWorker] API key updated, forcing refresh...');

            // Clear old cache and fetch fresh data
            await cacheManager.remove(CACHE_KEYS.ODDSJAM_ODDS);
            await refreshOddsData(true);
        }

        return {
            success: true,
            demoMode: oddsApiClient.isDemoMode(),
            remainingRequests: oddsApiClient.getRemainingRequests()
        };
    } catch (error) {
        console.error('[ServiceWorker] Save settings failed:', error);
        return { error: error.message };
    }
}

// Export for testing
export { refreshData, getMarketEV, saveSettings };
