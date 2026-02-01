# Kalshi EV Calculator Extension

A Chrome Extension that calculates **Expected Value (EV)** for prediction markets on [Kalshi](https://kalshi.com/) by comparing them against real-time sports betting odds from [The Odds API](https://the-odds-api.com/) (OddsJam data).

## Features

- ⚡ **Real-time EV Calculation**: Instantly see if a YES/NO contract is undervalued compared to sportsbook odds.
- 🎯 **Fuzzy Matching**: Automatically matches Kalshi markets to sports games using an intelligent naming algorithm (supports NBA, NFL, MLB, NHL).
- 💰 **Profit Calculator**: Built-in calculator to estimate potential profit, including fees.
- 🔒 **Privacy Focused**: All data is processed locally. Your API key is stored securely in Chrome local storage.

## Installation

1. **Clone or Download** this repository.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** (toggle in the top-right corner).
4. Click **Load unpacked**.
5. Select the folder containing this project (`Kalshi Chrome Extension`).

## Setup

1. Get a **Free API Key** from [The Odds API](https://the-odds-api.com/).
   - The free plan includes 500 requests/month, which is sufficient for casual use (the extension caches data for 1 hour).
2. Click the extension icon in your toolbar.
3. Paste your API Key in the settings and click **Save Settings**.
4. The status should change to **Live Mode**.

## Usage

1. Navigate to any sports market on [Kalshi.com](https://kalshi.com/).
2. A **floating EV widget** will appear on the right side of the screen.
3. The widget shows:
   - **True Probability**: The implied probability from sportsbooks (vigorish removed).
   - **Expected Value (EV%)**: Positive EV means the bet is mathematically profitable.

## ⚠️ Important Limitations

- **Low Liquidity Markets**: Be cautious with markets that have low volume or wide bid-ask spreads. The "Last Traded Price" might not reflect current market sentiment, making EV calculations potentially misleading if you cannot fill orders at that price.
- **Live Games**: This extension caches data for 1 hour to respect API rate limits. **Do not use this for live in-game betting**, as the cached odds will be delayed compared to real-time game events, future work is planned to support live betting.

## Troubleshooting

- **Mode: Loading...**: If the extension hangs, go to `chrome://extensions`, find the card, and click the refresh icon.
- **No Data**: Ensure you are on a supported sports market. Politics and Economics markets are not currently supported via The Odds API.
- **Match Not Found**: The fuzzy matcher is strict (65% confidence). Some niche markets might not match automatically.

## Disclaimer

This tool is for informational purposes only. It does not guarantee profits. Prediction markets involve risk. Trade responsibly.
