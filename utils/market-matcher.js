/**
 * Market Matcher
 * Matches Kalshi markets to The Odds API games
 * STRICT matching - requires BOTH teams to match
 */

// Kalshi ticker patterns that indicate sports
const TICKER_SPORT_PATTERNS = {
    'KXNBA': 'basketball_nba',
    'KXNFL': 'americanfootball_nfl',
    'KXMLB': 'baseball_mlb',
    'KXNHL': 'icehockey_nhl',
    'KXNCAAF': 'americanfootball_ncaaf',
    'KXNCAAB': 'basketball_ncaab',
    'KXMMA': 'mma_mixed_martial_arts',
    'KXUFC': 'mma_mixed_martial_arts'
};

// Team name normalization - maps variations to canonical names
const TEAM_NORMALIZATIONS = {
    // NBA
    '76ers': 'philadelphia', 'sixers': 'philadelphia',
    'celtics': 'boston',
    'lakers': 'los angeles lakers',
    'clippers': 'los angeles clippers',
    'warriors': 'golden state',
    'knicks': 'new york knicks',
    'nets': 'brooklyn',
    'heat': 'miami',
    'bulls': 'chicago',
    'cavs': 'cleveland', 'cavaliers': 'cleveland',
    'kings': 'sacramento',
    'bucks': 'milwaukee',
    'wizards': 'washington',
    'grizzlies': 'memphis',
    'nuggets': 'denver',
    'hornets': 'charlotte',
    'hawks': 'atlanta',
    'pistons': 'detroit',
    'pacers': 'indiana',
    'magic': 'orlando',
    'raptors': 'toronto',
    'timberwolves': 'minnesota',
    'pelicans': 'new orleans',
    'thunder': 'oklahoma city',
    'suns': 'phoenix',
    'blazers': 'portland', 'trail blazers': 'portland',
    'spurs': 'san antonio',
    'jazz': 'utah',
    'mavericks': 'dallas', 'mavs': 'dallas',
    'rockets': 'houston'
};

class MarketMatcher {
    /**
     * Find matching game for a Kalshi market
     * STRICT: Requires BOTH teams from Kalshi to match
     */
    static findMatch(kalshiMarket, oddsGames) {
        if (!kalshiMarket || !oddsGames || oddsGames.length === 0) {
            return { game: null, confidence: 0, message: 'No odds data available' };
        }

        const marketTitle = (kalshiMarket.title || kalshiMarket.eventTitle || '').toLowerCase();
        const marketTicker = (kalshiMarket.ticker || '').toUpperCase();

        // Extract both teams from market - need BOTH for valid match
        const kalshiTeams = this.extractTeamsFromTitle(marketTitle);

        if (!kalshiTeams.team1 || !kalshiTeams.team2) {
            return {
                game: null,
                confidence: 0,
                message: 'Could not extract team names from market'
            };
        }

        console.log('[MarketMatcher] Kalshi teams:', kalshiTeams);

        // Detect sport from ticker
        const sportKey = this.detectSportKey(marketTicker);

        if (!sportKey) {
            return {
                game: null,
                confidence: 0,
                message: 'Not a sports market'
            };
        }

        // Filter games by sport (including related futures markets)
        const sportGames = oddsGames.filter(g => {
            const gameSport = (g.sport_key || g.sport || '').toLowerCase();
            const targetSport = sportKey.toLowerCase();

            // Match exact sport OR related futures (e.g. nfl matches nfl_super_bowl_winner)
            return gameSport === targetSport || gameSport.startsWith(targetSport + '_');
        });

        if (sportGames.length === 0) {
            const sportName = sportKey.split('_').pop().toUpperCase();
            return {
                game: null,
                confidence: 0,
                message: `No ${sportName} odds data`
            };
        }

        // Find game where BOTH teams match
        for (const game of sportGames) {
            const homeTeam = (game.home_team || game.homeTeam || '').toLowerCase();
            const awayTeam = (game.away_team || game.awayTeam || '').toLowerCase();

            const homeMatches = this.teamsMatch(kalshiTeams.team1, homeTeam) ||
                this.teamsMatch(kalshiTeams.team2, homeTeam);
            const awayMatches = this.teamsMatch(kalshiTeams.team1, awayTeam) ||
                this.teamsMatch(kalshiTeams.team2, awayTeam);

            // REQUIRE BOTH to match
            if (homeMatches && awayMatches) {
                console.log('[MarketMatcher] Found BOTH teams match!', homeTeam, 'vs', awayTeam);

                // Determine which Kalshi team is home and which is away
                const kalshiTeam1IsHome = this.teamsMatch(kalshiTeams.team1, homeTeam);

                return {
                    game: {
                        ...game,
                        homeTeam: game.home_team || game.homeTeam,
                        awayTeam: game.away_team || game.awayTeam
                    },
                    confidence: 1.0,
                    matchType: 'high',
                    // Map Kalshi display order to sportsbook teams
                    teamMapping: {
                        kalshiTeam1: kalshiTeams.team1,
                        kalshiTeam2: kalshiTeams.team2,
                        team1IsSportsbookHome: kalshiTeam1IsHome
                    }
                };
            }
        }

        return {
            game: null,
            confidence: 0,
            message: `No matching game found for ${kalshiTeams.team1} vs ${kalshiTeams.team2}`
        };
    }

    /**
     * Extract both team names from market title
     * Handles "Team A at Team B" or "Team A vs Team B" format
     */
    static extractTeamsFromTitle(title) {
        if (!title) return { team1: null, team2: null };

        // Try "at" format (most common on Kalshi)
        let match = title.match(/^(.+?)\s+at\s+(.+?)$/i);
        if (match) {
            return {
                team1: this.normalizeTeamName(match[1].trim()),
                team2: this.normalizeTeamName(match[2].trim())
            };
        }

        // Try "vs" format
        match = title.match(/^(.+?)\s+(?:vs\.?|versus)\s+(.+?)$/i);
        if (match) {
            return {
                team1: this.normalizeTeamName(match[1].trim()),
                team2: this.normalizeTeamName(match[2].trim())
            };
        }

        // Try "@" format
        match = title.match(/^(.+?)\s+@\s+(.+?)$/i);
        if (match) {
            return {
                team1: this.normalizeTeamName(match[1].trim()),
                team2: this.normalizeTeamName(match[2].trim())
            };
        }

        // Try format with prefix (common in futures like "Champion: A vs B")
        match = title.match(/:\s+(.+?)\s+(?:vs\.?|versus)\s+(.+?)$/i);
        if (match) {
            return {
                team1: this.normalizeTeamName(match[1].trim()),
                team2: this.normalizeTeamName(match[2].trim())
            };
        }

        return { team1: null, team2: null };
    }

    /**
     * Normalize team name for comparison
     */
    static normalizeTeamName(name) {
        const lower = name.toLowerCase();

        // Check if it's a known alias
        for (const [alias, canonical] of Object.entries(TEAM_NORMALIZATIONS)) {
            if (lower.includes(alias)) {
                return canonical;
            }
        }

        return lower;
    }

    /**
     * Check if two team names refer to the same team
     */
    static teamsMatch(team1, team2) {
        if (!team1 || !team2) return false;

        const t1 = team1.toLowerCase();
        const t2 = team2.toLowerCase();

        // Direct match
        if (t1 === t2) return true;
        if (t1.includes(t2) || t2.includes(t1)) return true;

        // Check if city names match
        const t1Words = t1.split(' ');
        const t2Words = t2.split(' ');

        for (const word of t1Words) {
            if (word.length > 3 && t2.includes(word)) return true;
        }

        for (const word of t2Words) {
            if (word.length > 3 && t1.includes(word)) return true;
        }

        return false;
    }

    /**
     * Detect sport API key from ticker
     */
    static detectSportKey(ticker) {
        for (const [pattern, sportKey] of Object.entries(TICKER_SPORT_PATTERNS)) {
            if (ticker.includes(pattern)) {
                return sportKey;
            }
        }
        return null;
    }

    /**
     * Find match with LLM fallback
     * First tries pattern matching, then falls back to LLM if configured
     * @param {Object} kalshiMarket - Kalshi market data
     * @param {Array} oddsGames - Available games from The Odds API
     * @param {Object} groqClient - Optional Groq client for LLM matching
     * @returns {Promise<Object>} - Match result
     */
    static async findMatchWithFuzzy(kalshiMarket, oddsGames) {
        // First try pattern matching
        const patternMatch = this.findMatch(kalshiMarket, oddsGames);

        // If pattern matching found a match, return it
        if (patternMatch.game) {
            patternMatch.matchSource = 'pattern';
            return patternMatch;
        }

        // Fuzzy Match Fallback (Replaces LLM)

        // DON'T use Fuzzy Match for markets that aren't recognized sports
        if (patternMatch.message === 'Not a sports market' ||
            patternMatch.message === 'Could not extract team names from market') {
            console.log('[MarketMatcher] Skipping Fuzzy Match - not a supported sports market');
            return patternMatch;
        }

        console.log('[MarketMatcher] Pattern match failed, trying Fuzzy Match fallback...');

        // CRITICAL: Filter games by sport first
        const marketTicker = (kalshiMarket.ticker || '').toUpperCase();
        const sportKey = this.detectSportKey(marketTicker);

        // Extract parsed teams from Kalshi title
        const kalshiTeams = this.extractTeamsFromTitle((kalshiMarket.title || kalshiMarket.eventTitle || ''));
        if (!kalshiTeams.team1 || !kalshiTeams.team2) {
            return patternMatch;
        }

        let candidateGames = oddsGames;
        if (sportKey) {
            candidateGames = oddsGames.filter(g => {
                const gameSport = (g.sport_key || g.sport || '').toLowerCase();
                const targetSport = sportKey.toLowerCase();
                // Match exact sport OR related futures
                return gameSport === targetSport || gameSport.startsWith(targetSport + '_');
            });
        }

        // Use Fuzzy matching instead of LLM
        const fuzzyMatch = this.findFuzzyMatch(kalshiTeams, candidateGames);

        if (fuzzyMatch) {
            console.log('[MarketMatcher] Fuzzy match found:', fuzzyMatch.reasoning);
            return {
                game: fuzzyMatch.game,
                confidence: fuzzyMatch.confidence,
                matchSource: 'fuzzy',
                matchType: 'fuzzy',
                reasoning: fuzzyMatch.reasoning
            };
        }

        return patternMatch;
    }

    /**
     * Find best fuzzy match using Levenshtein distance
     * Strict requirment: BOTH teams must match with high confidence
     */
    static findFuzzyMatch(kalshiTeams, games) {
        let bestMatch = null;
        let highestScore = 0;

        // Threshold: 0.65 means 65% similarity required
        const THRESHOLD = 0.65;

        for (const game of games) {
            // Handle H2H games
            if (game.home_team && game.away_team) {
                const home = this.normalizeTeamName(game.home_team);
                const away = this.normalizeTeamName(game.away_team);

                // Check both combinations (Team1=Home, Team2=Away OR Team1=Away, Team2=Home)
                const score1 = (this.similarity(kalshiTeams.team1, home) + this.similarity(kalshiTeams.team2, away)) / 2;
                const score2 = (this.similarity(kalshiTeams.team1, away) + this.similarity(kalshiTeams.team2, home)) / 2;

                const maxScore = Math.max(score1, score2);

                if (maxScore > highestScore && maxScore >= THRESHOLD) {
                    highestScore = maxScore;
                    bestMatch = {
                        game: game,
                        confidence: maxScore,
                        reasoning: `Score: ${maxScore.toFixed(2)}`
                    };
                }
            }

            // Handle Outrights/Futures (check outcomes)
            else if (game.bookmakers && game.bookmakers.length > 0) {
                const outcomes = game.bookmakers[0].markets[0]?.outcomes || [];
                const outcomeNames = outcomes.map(o => this.normalizeTeamName(o.name));

                const team1MaxSim = Math.max(...outcomeNames.map(n => this.similarity(kalshiTeams.team1, n)));
                const team2MaxSim = Math.max(...outcomeNames.map(n => this.similarity(kalshiTeams.team2, n)));

                const avgSim = (team1MaxSim + team2MaxSim) / 2;

                if (avgSim > highestScore && avgSim >= THRESHOLD) {
                    highestScore = avgSim;
                    bestMatch = {
                        game: game,
                        confidence: avgSim,
                        reasoning: `Futures Match: ${avgSim.toFixed(2)}`
                    };
                }
            }
        }

        return bestMatch;
    }

    /**
     * Calculate similarity between two strings (0 to 1)
     */
    static similarity(s1, s2) {
        if (!s1 || !s2) return 0;
        const longer = s1.length > s2.length ? s1 : s2;
        const shorter = s1.length > s2.length ? s2 : s1;
        const longerLength = longer.length;
        if (longerLength === 0) return 1.0;
        if (longer.includes(shorter)) return 0.95;
        const distance = this.levenshtein(longer, shorter);
        return (longerLength - distance) / longerLength;
    }

    /**
     * Compute Levenshtein distance
     */
    static levenshtein(a, b) {
        const matrix = [];
        for (let i = 0; i <= b.length; i++) matrix[i] = [i];
        for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
        for (let i = 1; i <= b.length; i++) {
            for (let j = 1; j <= a.length; j++) {
                if (b.charAt(i - 1) === a.charAt(j - 1)) {
                    matrix[i][j] = matrix[i - 1][j - 1];
                } else {
                    matrix[i][j] = Math.min(matrix[i - 1][j - 1] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j] + 1);
                }
            }
        }
        return matrix[b.length][a.length];
    }
}

export { MarketMatcher, TICKER_SPORT_PATTERNS, TEAM_NORMALIZATIONS };
