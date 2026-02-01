/**
 * Kalshi API Client
 * Fetches market data from Kalshi's public API
 * 
 * URL structure: kalshi.com/markets/{series_ticker}/{event_name}/{event_ticker}
 * API base: https://api.elections.kalshi.com/v1
 */

const KALSHI_API_BASE = 'https://api.elections.kalshi.com/v1';

class KalshiClient {
    constructor() {
        this.baseUrl = KALSHI_API_BASE;
    }

    /**
     * Make API request to Kalshi
     */
    async request(endpoint, params = {}) {
        const url = new URL(`${this.baseUrl}${endpoint}`);
        Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== null) {
                url.searchParams.append(key, value);
            }
        });

        try {
            console.log('[KalshiClient] Fetching:', url.toString());
            const response = await fetch(url.toString(), {
                method: 'GET',
                headers: { 'Accept': 'application/json' }
            });

            if (!response.ok) {
                throw new Error(`Kalshi API error: ${response.status}`);
            }

            return await response.json();
        } catch (error) {
            console.error('[KalshiClient] Request failed:', error);
            throw error;
        }
    }

    /**
     * Parse the URL to extract series and event tickers
     */
    parseMarketUrl(urlPath) {
        // Match: /markets/series/name/event_ticker
        const match = urlPath.match(/\/markets\/([^\/]+)\/[^\/]+\/([^\/\?#]+)/);
        if (match) {
            return {
                seriesTicker: match[1].toUpperCase(),
                eventTicker: match[2].toUpperCase()
            };
        }

        // Fallback: try simple /markets/ticker format
        const simpleMatch = urlPath.match(/\/markets\/([^\/\?#]+)/);
        if (simpleMatch) {
            const ticker = simpleMatch[1].toUpperCase();
            return { seriesTicker: ticker, eventTicker: ticker };
        }

        return null;
    }

    /**
     * Extract team names from event title
     * Format: "Team A at Team B" or "Team A vs Team B"
     */
    extractTeamsFromTitle(title) {
        if (!title) return { team1: null, team2: null };

        // Try "at" format first (e.g., "Milwaukee at Washington")
        let match = title.match(/^(.+?)\s+at\s+(.+?)$/i);
        if (match) {
            return { team1: match[1].trim(), team2: match[2].trim() };
        }

        // Try "vs" format (e.g., "Milwaukee vs Washington")
        match = title.match(/^(.+?)\s+(?:vs\.?|versus)\s+(.+?)$/i);
        if (match) {
            return { team1: match[1].trim(), team2: match[2].trim() };
        }

        // Try "@" format
        match = title.match(/^(.+?)\s+@\s+(.+?)$/i);
        if (match) {
            return { team1: match[1].trim(), team2: match[2].trim() };
        }

        return { team1: null, team2: null };
    }

    /**
     * Get event data with ALL markets
     */
    async getEvent(seriesTicker, eventTicker) {
        const response = await this.request(`/series/${seriesTicker}/events/${eventTicker}`);
        return response;
    }

    /**
     * Get market data from URL path - returns ALL markets in event
     */
    async getMarketFromUrl(urlPath) {
        const parsed = this.parseMarketUrl(urlPath);

        if (!parsed) {
            throw new Error('Could not parse market URL');
        }

        console.log('[KalshiClient] Parsed URL:', parsed);

        try {
            const eventData = await this.getEvent(parsed.seriesTicker, parsed.eventTicker);

            if (eventData && eventData.event) {
                const event = eventData.event;
                const markets = event.markets || [];

                console.log('[KalshiClient] Found', markets.length, 'markets in event');
                console.log('[KalshiClient] Event title:', event.title);
                console.log('[KalshiClient] First market:', JSON.stringify(markets[0]));

                // Extract team names from event title
                const { team1, team2 } = this.extractTeamsFromTitle(event.title);
                console.log('[KalshiClient] Extracted teams:', team1, 'vs', team2);

                // Process markets with better name extraction
                const processedMarkets = markets.map((m, index) => {
                    // Try multiple fields for the outcome name
                    let outcomeName = m.yes_sub_title  // "Yes means..." subtitle
                        || m.subtitle                     // general subtitle
                        || m.outcome                      // outcome field
                        || m.title                        // market title
                        || (index === 0 && team1)         // first team from event title  
                        || (index === 1 && team2)         // second team from event title
                        || `Option ${index + 1}`;         // fallback

                    // If name is too long (full sentence), extract key part
                    if (outcomeName && outcomeName.length > 30) {
                        // Try to extract team name from longer text
                        if (team1 && outcomeName.toLowerCase().includes(team1.toLowerCase())) {
                            outcomeName = team1;
                        } else if (team2 && outcomeName.toLowerCase().includes(team2.toLowerCase())) {
                            outcomeName = team2;
                        }
                    }

                    return {
                        ticker: m.ticker,
                        title: outcomeName,
                        yesPrice: m.yes_price || m.last_price || 50,
                        noPrice: m.no_price || (100 - (m.yes_price || 50)),
                        volume: m.volume || 0,
                        status: m.status
                    };
                });

                // If we couldn't get names from API but have teams from title, use those
                if (processedMarkets.length === 2 && team1 && team2) {
                    if (processedMarkets[0].title === 'Option 1' || !processedMarkets[0].title) {
                        processedMarkets[0].title = team1;
                    }
                    if (processedMarkets[1].title === 'Option 2' || !processedMarkets[1].title) {
                        processedMarkets[1].title = team2;
                    }
                }

                return {
                    eventTitle: event.title,
                    eventTicker: parsed.eventTicker,
                    seriesTicker: parsed.seriesTicker,
                    category: event.category,
                    status: event.status,
                    isMultiOutcome: markets.length > 1,
                    markets: processedMarkets,
                    teams: { team1, team2 },
                    primaryMarket: processedMarkets[0] || null
                };
            }

            throw new Error('No event data returned');
        } catch (error) {
            console.error('[KalshiClient] Failed to get event:', error);
            throw error;
        }
    }

    /**
     * Get specific market by ticker (legacy)
     */
    async getMarket(ticker) {
        const upperTicker = ticker.toUpperCase();
        const seriesTicker = upperTicker.split('-')[0];

        try {
            const eventData = await this.getEvent(seriesTicker, upperTicker);
            if (eventData && eventData.event) {
                return this.processEventToMarket(eventData.event);
            }
        } catch (e) {
            console.log('[KalshiClient] Event fetch failed:', e.message);
        }

        throw new Error(`Could not fetch market: ${ticker}`);
    }

    /**
     * Process event data into market format
     */
    processEventToMarket(event) {
        const markets = event.markets || [];
        const { team1, team2 } = this.extractTeamsFromTitle(event.title);

        return {
            eventTitle: event.title,
            isMultiOutcome: markets.length > 1,
            teams: { team1, team2 },
            markets: markets.map((m, i) => ({
                ticker: m.ticker,
                title: m.subtitle || m.yes_sub_title || (i === 0 ? team1 : team2) || m.ticker,
                yesPrice: m.yes_price || 50,
                noPrice: m.no_price || 50,
                volume: m.volume || 0
            }))
        };
    }

    /**
     * Get processed market prices - handles multi-outcome
     */
    getMarketPrices(marketData) {
        if (!marketData) return null;

        // Handle multi-outcome markets
        if (marketData.isMultiOutcome && marketData.markets) {
            const outcomes = marketData.markets.map(m => {
                const yesPrice = typeof m.yesPrice === 'number' && m.yesPrice <= 1
                    ? m.yesPrice * 100
                    : m.yesPrice || 50;

                return {
                    ticker: m.ticker,
                    title: m.title || 'Unknown',
                    price: yesPrice / 100, // probability 0-1
                    priceCents: yesPrice,
                    volume: m.volume
                };
            });

            return {
                type: 'multi',
                eventTitle: marketData.eventTitle,
                ticker: marketData.eventTicker,
                teams: marketData.teams,
                outcomes: outcomes,
                // For compatibility
                title: marketData.eventTitle,
                yesPrice: outcomes[0]?.price || 0.5,
                noPrice: 1 - (outcomes[0]?.price || 0.5)
            };
        }

        // Handle binary Yes/No markets
        const market = marketData.primaryMarket || marketData.markets?.[0] || marketData;
        let yesPrice = market.yesPrice || market.yes_price || market.yes_bid || 50;
        let noPrice = market.noPrice || market.no_price || market.no_bid || (100 - yesPrice);

        // Normalize to 0-100 if needed
        if (yesPrice <= 1) {
            yesPrice = yesPrice * 100;
            noPrice = noPrice * 100;
        }

        return {
            type: 'binary',
            ticker: market.ticker || marketData.eventTicker,
            title: marketData.eventTitle || market.title || 'Unknown Market',
            teams: marketData.teams,
            yesPrice: yesPrice / 100,
            noPrice: noPrice / 100,
            yesPriceCents: yesPrice,
            noPriceCents: noPrice,
            volume: market.volume || 0,
            status: market.status || 'open'
        };
    }
}

const kalshiClient = new KalshiClient();
export { kalshiClient, KalshiClient };
