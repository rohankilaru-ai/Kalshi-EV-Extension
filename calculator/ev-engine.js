/**
 * EV Calculator Engine
 * Calculates Expected Value for Kalshi markets using OddsJam "true" odds
 */

class EVEngine {
    /**
     * Calculate EV for a Kalshi market
     * 
     * Formula:
     * EV = (True Probability × Profit if Win) - ((1 - True Probability) × Loss if Lose)
     * 
     * For a $1 bet on "Yes" at price P:
     * - Cost = P (price in cents, e.g., 55 cents = $0.55)
     * - Profit if Yes wins = $1 - P = 1 - 0.55 = $0.45
     * - Loss if No wins = P = $0.55
     * 
     * EV = (TrueProb × (1-P)) - ((1-TrueProb) × P)
     * EV% = EV / P × 100
     * 
     * @param {number} kalshiPrice - Kalshi Yes price (0-1)
     * @param {number} trueProb - True probability from OddsJam (0-1)
     * @returns {Object} EV calculation results
     */
    static calculateEV(kalshiPrice, trueProb) {
        if (typeof kalshiPrice !== 'number' || typeof trueProb !== 'number') {
            return { error: 'Invalid inputs', ev: null, evPercent: null };
        }

        // Validate inputs
        if (kalshiPrice <= 0 || kalshiPrice >= 1) {
            return { error: 'Kalshi price must be between 0 and 1', ev: null, evPercent: null };
        }
        if (trueProb < 0 || trueProb > 1) {
            return { error: 'True probability must be between 0 and 1', ev: null, evPercent: null };
        }

        // Calculate EV for a $1 stake
        const profitIfWin = 1 - kalshiPrice;
        const lossIfLose = kalshiPrice;

        const ev = (trueProb * profitIfWin) - ((1 - trueProb) * lossIfLose);
        const evPercent = (ev / kalshiPrice) * 100;

        return {
            ev: ev,
            evPercent: evPercent,
            profitIfWin: profitIfWin,
            stake: kalshiPrice,
            trueProb: trueProb,
            kalshiImpliedProb: kalshiPrice,
            edge: (trueProb - kalshiPrice) * 100, // Edge in percentage points
            isPositiveEV: ev > 0
        };
    }

    /**
     * Calculate EV for both Yes and No sides
     * @param {number} yesPrice - Kalshi Yes price (0-1)
     * @param {number} yesTrueProb - True probability for Yes (0-1)
     * @returns {Object} Both side calculations
     */
    static calculateBothSides(yesPrice, yesTrueProb) {
        const noPrice = 1 - yesPrice;
        const noTrueProb = 1 - yesTrueProb;

        const yesEV = this.calculateEV(yesPrice, yesTrueProb);
        const noEV = this.calculateEV(noPrice, noTrueProb);

        return {
            yes: yesEV,
            no: noEV,
            bestSide: (yesEV.evPercent || 0) > (noEV.evPercent || 0) ? 'yes' : 'no',
            bestEV: Math.max(yesEV.evPercent || 0, noEV.evPercent || 0)
        };
    }

    /**
     * Calculate Kelly Criterion for optimal bet sizing
     * Kelly % = (bp - q) / b
     * where:
     *   b = odds received (profit/stake)
     *   p = probability of winning
     *   q = probability of losing (1-p)
     * 
     * @param {number} price - Kalshi price (0-1)
     * @param {number} trueProb - True probability (0-1)
     * @param {number} fraction - Kelly fraction (default 0.25 = quarter Kelly)
     * @returns {Object} Kelly sizing recommendation
     */
    static calculateKelly(price, trueProb, fraction = 0.25) {
        if (price <= 0 || price >= 1 || trueProb <= 0 || trueProb > 1) {
            return { kellyPercent: 0, recommendation: 'No bet', fullKelly: 0 };
        }

        const b = (1 - price) / price; // Odds expressed as profit/stake
        const p = trueProb;
        const q = 1 - trueProb;

        const fullKelly = ((b * p) - q) / b;
        const fractionalKelly = fullKelly * fraction;

        // Clamp between 0 and a reasonable max
        const kellyPercent = Math.max(0, Math.min(fractionalKelly * 100, 25));

        let recommendation;
        if (kellyPercent <= 0) {
            recommendation = 'No bet (negative EV)';
        } else if (kellyPercent < 1) {
            recommendation = 'Small edge - minimal position';
        } else if (kellyPercent < 5) {
            recommendation = 'Moderate edge';
        } else {
            recommendation = 'Strong edge';
        }

        return {
            kellyPercent: kellyPercent,
            fullKelly: fullKelly * 100,
            recommendation: recommendation,
            fractionUsed: fraction
        };
    }

    /**
     * Generate EV analysis for a market with matched OddsJam data
     * @param {Object} kalshiMarket - Kalshi market data
     * @param {Object} oddsJamMatch - Matched OddsJam data
     * @returns {Object} Complete EV analysis
     */
    static analyzeMarket(kalshiMarket, oddsJamMatch) {
        if (!kalshiMarket) {
            return { error: 'No Kalshi market data', hasMatch: false };
        }

        const yesPrice = kalshiMarket.yesPrice || kalshiMarket.yes_bid / 100 || 0.5;

        // If no OddsJam match, provide Kalshi-only analysis
        if (!oddsJamMatch || !oddsJamMatch.game) {
            return {
                hasMatch: false,
                kalshiOnly: true,
                yesPrice: yesPrice,
                noPrice: 1 - yesPrice,
                kalshiImpliedProb: yesPrice,
                message: 'No matching sportsbook data - showing Kalshi odds only',
                ev: null,
                evPercent: null
            };
        }

        // Extract true probability from matched game
        const game = oddsJamMatch.game;
        let homeTrueProb = 0.5;
        let awayTrueProb = 0.5;

        // Get both home and away true probabilities
        if (game.markets?.moneyline) {
            homeTrueProb = game.markets.moneyline.home?.trueProb || 0.5;
            awayTrueProb = game.markets.moneyline.away?.trueProb || (1 - homeTrueProb);
        }

        // Pass team names and their probabilities so widget can match by name
        const sportsbookData = {
            homeTeam: (game.homeTeam || '').toLowerCase(),
            awayTeam: (game.awayTeam || '').toLowerCase(),
            homeProb: homeTrueProb,
            awayProb: awayTrueProb
        };

        // Simple both sides calculation using first outcome price
        const bothSides = this.calculateBothSides(yesPrice, homeTrueProb);

        return {
            hasMatch: true,
            confidence: oddsJamMatch.confidence,
            matchType: oddsJamMatch.matchType,
            kalshiMarket: {
                ticker: kalshiMarket.ticker,
                title: kalshiMarket.title,
                yesPrice: yesPrice,
                noPrice: 1 - yesPrice
            },
            oddsGame: {
                id: game.id,
                homeTeam: game.homeTeam,
                awayTeam: game.awayTeam,
                sport: game.sport
            },
            sportsbookData: sportsbookData, // For name-based matching in widget
            analysis: bothSides,
            kelly: this.calculateKelly(yesPrice, homeTrueProb),
            recommendation: this.generateRecommendation(bothSides, this.calculateKelly(yesPrice, homeTrueProb))
        };
    }

    /**
     * Generate human-readable recommendation
     * @param {Object} bothSides - Both sides EV analysis
     * @param {Object} kelly - Kelly criterion results
     * @returns {Object} Recommendation
     */
    static generateRecommendation(bothSides, kelly) {
        const bestSide = bothSides.bestSide;
        const bestEV = bothSides[bestSide];

        if (!bestEV || !bestEV.isPositiveEV) {
            return {
                action: 'PASS',
                reason: 'No positive EV opportunity',
                color: 'gray'
            };
        }

        if (bestEV.evPercent < 2) {
            return {
                action: 'MARGINAL',
                side: bestSide.toUpperCase(),
                evPercent: bestEV.evPercent.toFixed(2),
                reason: 'Small edge, proceed with caution',
                color: 'yellow'
            };
        }

        if (bestEV.evPercent < 5) {
            return {
                action: 'CONSIDER',
                side: bestSide.toUpperCase(),
                evPercent: bestEV.evPercent.toFixed(2),
                reason: 'Moderate positive EV',
                color: 'lightgreen'
            };
        }

        return {
            action: 'FAVORABLE',
            side: bestSide.toUpperCase(),
            evPercent: bestEV.evPercent.toFixed(2),
            reason: 'Strong positive EV opportunity',
            color: 'green'
        };
    }
}

export { EVEngine };
