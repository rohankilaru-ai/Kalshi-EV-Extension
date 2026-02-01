/**
 * Popup Script
 * Handles settings management and status display
 */

// DOM Elements
const elements = {
    modeStatus: document.getElementById('mode-status'),
    lastRefresh: document.getElementById('last-refresh'),
    cachedCount: document.getElementById('cached-count'),
    apiKey: document.getElementById('api-key'),

    debugMode: document.getElementById('debug-mode'),
    saveBtn: document.getElementById('save-btn'),
    refreshBtn: document.getElementById('refresh-btn'),
    clearCacheBtn: document.getElementById('clear-cache-btn'),
    messageContainer: document.getElementById('message-container')
};

/**
 * Show a message to the user
 */
function showMessage(text, type = 'info') {
    const message = document.createElement('div');
    message.className = `message message-${type}`;
    message.textContent = text;

    elements.messageContainer.appendChild(message);

    // Auto-remove after 3 seconds
    setTimeout(() => {
        message.classList.add('fade-out');
        setTimeout(() => message.remove(), 300);
    }, 3000);
}

/**
 * Load current settings and status
 */
async function loadStatus() {
    try {
        // Get settings
        const settings = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });

        if (settings.oddsApiKey) {
            elements.apiKey.value = settings.oddsApiKey;
            elements.modeStatus.textContent = 'Live Mode';
            elements.modeStatus.classList.add('live');
        } else {
            elements.modeStatus.textContent = 'Demo Mode';
            elements.modeStatus.classList.add('demo');
        }

        if (settings.debugMode) {
            elements.debugMode.checked = true;
        }

        // Get cache stats
        const stats = await chrome.runtime.sendMessage({ type: 'GET_CACHE_STATS' });

        if (stats.entries) {
            const oddsJamEntry = stats.entries['oddsjam_odds'] || stats.entries['kalshi_markets'];
            if (oddsJamEntry && oddsJamEntry.timestamp) {
                const lastRefresh = new Date(oddsJamEntry.timestamp);
                elements.lastRefresh.textContent = lastRefresh.toLocaleString();
            }

            // Count cached games
            const oddsJamData = stats.entries['oddsjam_odds'];
            if (oddsJamData) {
                // Estimate count from size (rough approximation)
                elements.cachedCount.textContent = stats.totalKeys > 0 ? 'Active' : '0';
            }
        }
    } catch (error) {
        console.error('Failed to load status:', error);
        showMessage('Failed to load status', 'error');
    }
}

/**
 * Save settings
 */
async function saveSettings() {
    const settings = {
        oddsApiKey: elements.apiKey.value.trim(),
        debugMode: elements.debugMode.checked
    };

    try {
        elements.saveBtn.disabled = true;
        elements.saveBtn.textContent = 'Saving...';

        const response = await chrome.runtime.sendMessage({
            type: 'SAVE_SETTINGS',
            settings: settings
        });

        if (response.success) {
            showMessage('Settings saved successfully!', 'success');
            await loadStatus(); // Refresh status display
        } else {
            throw new Error(response.error || 'Unknown error');
        }
    } catch (error) {
        console.error('Failed to save settings:', error);
        showMessage('Failed to save settings: ' + error.message, 'error');
    } finally {
        elements.saveBtn.disabled = false;
        elements.saveBtn.innerHTML = '<span class="btn-icon">💾</span> Save Settings';
    }
}

/**
 * Manually refresh data
 */
async function refreshData() {
    try {
        elements.refreshBtn.disabled = true;
        elements.refreshBtn.innerHTML = '<span class="btn-icon">⏳</span> Refreshing...';

        const response = await chrome.runtime.sendMessage({ type: 'REFRESH_DATA' });

        if (response.success) {
            showMessage('Data refreshed successfully!', 'success');
            await loadStatus();
        } else {
            throw new Error(response.error || 'Refresh failed');
        }
    } catch (error) {
        console.error('Failed to refresh data:', error);
        showMessage('Failed to refresh: ' + error.message, 'error');
    } finally {
        elements.refreshBtn.disabled = false;
        elements.refreshBtn.innerHTML = '<span class="btn-icon">↻</span> Refresh Data';
    }
}

/**
 * Clear all cached data
 */
async function clearCache() {
    if (!confirm('Are you sure you want to clear all cached data?')) {
        return;
    }

    try {
        await chrome.storage.local.clear();
        showMessage('Cache cleared successfully!', 'success');
        await loadStatus();
    } catch (error) {
        console.error('Failed to clear cache:', error);
        showMessage('Failed to clear cache: ' + error.message, 'error');
    }
}

// Event Listeners
elements.saveBtn.addEventListener('click', saveSettings);
elements.refreshBtn.addEventListener('click', refreshData);
elements.clearCacheBtn.addEventListener('click', clearCache);

// Toggle API key visibility on focus
elements.apiKey.addEventListener('focus', () => {
    elements.apiKey.type = 'text';
});
elements.apiKey.addEventListener('blur', () => {
    elements.apiKey.type = 'password';
});

// Initialize
document.addEventListener('DOMContentLoaded', loadStatus);
