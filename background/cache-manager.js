/**
 * Cache Manager
 * Handles Chrome storage operations with TTL support
 */

const CACHE_KEYS = {
    KALSHI_MARKETS: 'kalshi_markets',
    ODDSJAM_ODDS: 'oddsjam_odds',
    SETTINGS: 'settings',
    LAST_REFRESH: 'last_refresh'
};

const DEFAULT_TTL = 60 * 60 * 1000; // 1 hour in milliseconds

class CacheManager {
    constructor() {
        this.storage = chrome.storage.local;
    }

    /**
     * Get item from cache
     * @param {string} key - Cache key
     * @returns {Promise<any>} Cached value or null
     */
    async get(key) {
        try {
            const result = await this.storage.get(key);
            const cached = result[key];

            if (!cached) return null;

            // Check if data has TTL and is expired
            if (cached.expiry && Date.now() > cached.expiry) {
                await this.remove(key);
                return null;
            }

            return cached.data !== undefined ? cached.data : cached;
        } catch (error) {
            console.error('[CacheManager] Get error:', error);
            return null;
        }
    }

    /**
     * Set item in cache with optional TTL
     * @param {string} key - Cache key
     * @param {any} data - Data to cache
     * @param {number} ttl - Time to live in milliseconds (optional)
     */
    async set(key, data, ttl = null) {
        try {
            const cacheEntry = {
                data,
                timestamp: Date.now(),
                expiry: ttl ? Date.now() + ttl : null
            };

            await this.storage.set({ [key]: cacheEntry });
        } catch (error) {
            console.error('[CacheManager] Set error:', error);
        }
    }

    /**
     * Remove item from cache
     * @param {string} key - Cache key
     */
    async remove(key) {
        try {
            await this.storage.remove(key);
        } catch (error) {
            console.error('[CacheManager] Remove error:', error);
        }
    }

    /**
     * Check if cache entry is stale
     * @param {string} key - Cache key
     * @param {number} maxAge - Maximum age in milliseconds
     * @returns {Promise<boolean>}
     */
    async isStale(key, maxAge = DEFAULT_TTL) {
        try {
            const result = await this.storage.get(key);
            const cached = result[key];

            if (!cached || !cached.timestamp) return true;

            return Date.now() - cached.timestamp > maxAge;
        } catch (error) {
            console.error('[CacheManager] IsStale error:', error);
            return true;
        }
    }

    /**
     * Get cache statistics
     * @returns {Promise<Object>}
     */
    async getStats() {
        try {
            const result = await this.storage.get(null);
            const keys = Object.keys(result);

            let totalSize = 0;
            const entries = {};

            for (const key of keys) {
                const entry = result[key];
                const size = JSON.stringify(entry).length;
                totalSize += size;
                entries[key] = {
                    size,
                    timestamp: entry.timestamp,
                    expiry: entry.expiry,
                    isExpired: entry.expiry ? Date.now() > entry.expiry : false
                };
            }

            return {
                totalKeys: keys.length,
                totalSizeBytes: totalSize,
                entries
            };
        } catch (error) {
            console.error('[CacheManager] GetStats error:', error);
            return { totalKeys: 0, totalSizeBytes: 0, entries: {} };
        }
    }

    /**
     * Clear all cached data
     */
    async clear() {
        try {
            await this.storage.clear();
        } catch (error) {
            console.error('[CacheManager] Clear error:', error);
        }
    }

    /**
     * Get last refresh timestamp for a specific data type
     * @param {string} dataType - Type of data (kalshi, oddsjam)
     * @returns {Promise<number|null>}
     */
    async getLastRefresh(dataType) {
        const refreshData = await this.get(CACHE_KEYS.LAST_REFRESH);
        return refreshData?.[dataType] || null;
    }

    /**
     * Update last refresh timestamp
     * @param {string} dataType - Type of data (kalshi, oddsjam)
     */
    async updateLastRefresh(dataType) {
        const refreshData = (await this.get(CACHE_KEYS.LAST_REFRESH)) || {};
        refreshData[dataType] = Date.now();
        await this.set(CACHE_KEYS.LAST_REFRESH, refreshData);
    }
}

// Export for module usage
const cacheManager = new CacheManager();
export { cacheManager, CacheManager, CACHE_KEYS, DEFAULT_TTL };
