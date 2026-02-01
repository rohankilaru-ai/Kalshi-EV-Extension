/**
 * The Odds API Client
 * Fetches odds data from The Odds API (https://the-odds-api.com/)
 * Free tier: 500 requests/month
 */

const ODDS_API_BASE = 'https://api.the-odds-api.com/v4';

// Demo data for testing without API key
const DEMO_ODDS_DATA = [
    {
        id: 'demo_nba_1',
        sport_key: 'basketball_nba',
        sport_title: 'NBA',
        commence_time: new Date(Date.now() + 86400000).toISOString(),
        home_team: 'Memphis Grizzlies',
        away_team: 'Denver Nuggets',
        bookmakers: [
            {
                key: 'fanduel',
                title: 'FanDuel',
                markets: [
                    {
                        key: 'h2h',
                        outcomes: [
                            { name: 'Memphis Grizzlies', price: 1.65 },
                            { name: 'Denver Nuggets', price: 2.30 }
                        ]
                    }
                ]
            }
        ]
    },
    {
        id: 'demo_nba_2',
        sport_key: 'basketball_nba',
        sport_title: 'NBA',
        commence_time: new Date(Date.now() + 172800000).toISOString(),
        home_team: 'Los Angeles Lakers',
        away_team: 'Boston Celtics',
        bookmakers: [
            {
                key: 'fanduel',
                title: 'FanDuel',
                markets: [
                    {
                        key: 'h2h',
                        outcomes: [
                            { name: 'Los Angeles Lakers', price: 2.10 },
                            { name: 'Boston Celtics', price: 1.75 }
                        ]
                    }
                ]
            }
        ]
    },
    {
        id: 'demo_nba_3',
        sport_key: 'basketball_nba',
        sport_title: 'NBA',
        commence_time: new Date(Date.now() + 86400000).toISOString(),
        home_team: 'Oklahoma City Thunder',
        away_team: 'Minnesota Timberwolves',
        bookmakers: [
            {
                key: 'fanduel',
                title: 'FanDuel',
                markets: [
                    {
                        key: 'h2h',
                        outcomes: [
                            { name: 'Oklahoma City Thunder', price: 1.50 },
                            { name: 'Minnesota Timberwolves', price: 2.60 }
                        ]
                    }
                ]
            }
        ]
    },
    {
        id: 'demo_nfl_1',
        sport_key: 'americanfootball_nfl',
        sport_title: 'NFL',
        commence_time: new Date(Date.now() + 604800000).toISOString(),
        home_team: 'Kansas City Chiefs',
        away_team: 'Philadelphia Eagles',
        bookmakers: [
            {
                key: 'fanduel',
                title: 'FanDuel',
                markets: [
                    {
                        key: 'h2h',
                        outcomes: [
                            { name: 'Kansas City Chiefs', price: 1.67 },
                            { name: 'Philadelphia Eagles', price: 2.25 }
                        ]
                    }
                ]
            }
        ]
    }
];

// Sport keys mapping for The Odds API
const SPORT_KEYS = {
    'NFL': 'americanfootball_nfl',
    'NCAAF': 'americanfootball_ncaaf',
    'NBA': 'basketball_nba',
    'NCAAB': 'basketball_ncaab',
    'MLB': 'baseball_mlb',
    'NHL': 'icehockey_nhl',
    'MMA': 'mma_mixed_martial_arts',
    'UFC': 'mma_mixed_martial_arts',
    'Soccer': 'soccer_usa_mls',
    'Tennis': 'tennis_atp_us_open'
};

class OddsApiClient {
    constructor() {
        this.baseUrl = ODDS_API_BASE;
        this.apiKey = null;
        this.demoMode = true;
        this.remainingRequests = null;
    }

    /**
     * Set API key for authenticated requests
     * Get free key at: https://the-odds-api.com/
     * @param {string} apiKey - The Odds API key
     */
    setApiKey(apiKey) {
        this.apiKey = apiKey;
        this.demoMode = !apiKey || apiKey.trim() === '';
    }

    /**
     * Check if running in demo mode
     * @returns {boolean}
     */
    isDemoMode() {
        return this.demoMode;
    }

    /**
     * Get remaining API requests
     * @returns {number|null}
     */
    getRemainingRequests() {
        return this.remainingRequests;
    }

    /**
     * Make authenticated API request
     * @param {string} endpoint - API endpoint
     * @param {Object} params - Query parameters
     * @returns {Promise<Object>}
     */
    async request(endpoint, params = {}) {
        if (this.demoMode) {
            console.log('[OddsApiClient] Running in demo mode, returning mock data');
            return this.getDemoData(endpoint);
        }

        const url = new URL(`${this.baseUrl}${endpoint}`);
        url.searchParams.append('apiKey', this.apiKey);

        Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== null) {
                url.searchParams.append(key, value);
            }
        });

        try {
            const response = await fetch(url.toString(), {
                method: 'GET',
                headers: {
                    'Accept': 'application/json'
                }
            });

            // Track remaining requests from headers
            const remaining = response.headers.get('x-requests-remaining');
            if (remaining) {
                this.remainingRequests = parseInt(remaining, 10);
                console.log(`[OddsApiClient] Remaining requests: ${this.remainingRequests}`);
            }

            if (!response.ok) {
                if (response.status === 401) {
                    throw new Error('Invalid API key - get a free key at the-odds-api.com');
                }
                if (response.status === 429) {
                    throw new Error('API rate limit exceeded - monthly quota reached');
                }
                throw new Error(`API error: ${response.status} ${response.statusText}`);
            }

            return await response.json();
        } catch (error) {
            console.error('[OddsApiClient] Request failed:', error);
            throw error;
        }
    }

    /**
     * Get demo data for testing
     * @param {string} endpoint - Endpoint to mock
     * @returns {Array}
     */
    getDemoData(endpoint) {
        if (endpoint.includes('/sports')) {
            return [
                { key: 'americanfootball_nfl', title: 'NFL', active: true },
                { key: 'basketball_nba', title: 'NBA', active: true },
                { key: 'baseball_mlb', title: 'MLB', active: true },
                { key: 'icehockey_nhl', title: 'NHL', active: true }
            ];
        }
        return DEMO_ODDS_DATA;
    }

    /**
     * Get list of available sports
     * Note: This endpoint doesn't count against quota
     * @returns {Promise<Array>}
     */
    async getSports() {
        return await this.request('/sports');
    }

    /**
     * Get odds for a specific sport
     * @param {string} sportKey - Sport key (e.g., 'americanfootball_nfl')
     * @param {Object} options - Additional options
     * @returns {Promise<Array>}
     */
    async getOdds(sportKey, options = {}) {
        // Auto-detect market type for futures
        let defaultMarkets = 'h2h';
        if (sportKey.includes('winner') || sportKey.includes('futures') || sportKey.includes('championship')) {
            defaultMarkets = 'outrights'; // The Odds API uses 'outrights'
        }

        const {
            regions = 'us',
            markets = defaultMarkets,
            oddsFormat = 'decimal',
            bookmakers
        } = options;

        const params = {
            regions,
            markets,
            oddsFormat
        };

        if (bookmakers) params.bookmakers = bookmakers;

        return await this.request(`/sports/${sportKey}/odds`, params);
    }

    /**
     * Get odds for all major US sports
     * @returns {Promise<Array>}
     */
    async getAllSportsOdds() {
        if (this.demoMode) {
            return DEMO_ODDS_DATA;
        }

        const sports = [
            'americanfootball_nfl',
            'americanfootball_nfl_super_bowl_winner',
            'basketball_nba',
            'baseball_mlb',
            'icehockey_nhl'
        ];
        const allOdds = [];

        for (const sport of sports) {
            try {
                const odds = await this.getOdds(sport);
                allOdds.push(...odds);
            } catch (error) {
                console.warn(`[OddsApiClient] Failed to fetch ${sport}:`, error.message);
            }
        }

        return allOdds;
    }

    /**
     * Convert decimal odds to implied probability
     * @param {number} decimalOdds - Decimal odds format
     * @returns {number} Implied probability (0-1)
     */
    static decimalToImpliedProbability(decimalOdds) {
        if (!decimalOdds || decimalOdds <= 1) return 0.5;
        return 1 / decimalOdds;
    }

    /**
     * Calculate consensus/true probability from multiple bookmakers
     * Averages the odds and removes vig
     * @param {Array} bookmakers - Array of bookmaker data
     * @param {string} teamName - Team to get probability for
     * @returns {Object} Probability data
     */
    static calculateTrueProbability(bookmakers, teamName) {
        if (!bookmakers || bookmakers.length === 0) {
            return { trueProb: 0.5, avgOdds: 2.0, bookmakerCount: 0 };
        }

        let totalOdds = 0;
        let count = 0;

        for (const bookmaker of bookmakers) {
            const h2hMarket = bookmaker.markets?.find(m => m.key === 'h2h');
            if (!h2hMarket) continue;

            const outcome = h2hMarket.outcomes?.find(o =>
                o.name.toLowerCase().includes(teamName.toLowerCase()) ||
                teamName.toLowerCase().includes(o.name.toLowerCase())
            );

            if (outcome?.price) {
                totalOdds += outcome.price;
                count++;
            }
        }

        if (count === 0) {
            return { trueProb: 0.5, avgOdds: 2.0, bookmakerCount: 0 };
        }

        const avgOdds = totalOdds / count;
        const impliedProb = this.decimalToImpliedProbability(avgOdds);

        // Simple vig removal - assume symmetric vig split
        // More accurate would be to calculate both sides
        const trueProb = Math.min(Math.max(impliedProb * 0.95, 0.01), 0.99);

        return {
            trueProb,
            avgOdds,
            impliedProb,
            bookmakerCount: count
        };
    }

    /**
     * Process raw odds data into normalized format for EV calculation
     * @param {Array} games - Raw games data from API
     * @returns {Array} Processed odds data
     */
    processOddsData(games) {
        if (!Array.isArray(games)) return [];

        return games.map(game => {
            const homeProb = OddsApiClient.calculateTrueProbability(
                game.bookmakers,
                game.home_team
            );
            const awayProb = OddsApiClient.calculateTrueProbability(
                game.bookmakers,
                game.away_team
            );

            // Normalize probabilities to sum to 1
            const totalProb = homeProb.trueProb + awayProb.trueProb;

            return {
                id: game.id,
                sport_key: game.sport_key, // Keep for matcher
                sport: game.sport_title || game.sport_key,
                league: game.sport_title,
                home_team: game.home_team, // snake_case for matcher
                away_team: game.away_team,
                homeTeam: game.home_team, // camelCase for display
                awayTeam: game.away_team,
                startDate: game.commence_time,
                markets: {
                    moneyline: {
                        home: {
                            impliedProb: homeProb.impliedProb,
                            trueProb: homeProb.trueProb / totalProb,
                            avgOdds: homeProb.avgOdds,
                            bookmakerCount: homeProb.bookmakerCount
                        },
                        away: {
                            impliedProb: awayProb.impliedProb,
                            trueProb: awayProb.trueProb / totalProb,
                            avgOdds: awayProb.avgOdds,
                            bookmakerCount: awayProb.bookmakerCount
                        }
                    }
                },
                bookmakerCount: game.bookmakers?.length || 0
            };
        });
    }
}

// Export for module usage
const oddsApiClient = new OddsApiClient();
export { oddsApiClient, OddsApiClient, DEMO_ODDS_DATA, SPORT_KEYS };
