/**
 * Content Script
 * Injected on Kalshi market pages to detect current market and display EV widget
 */

(function () {
  'use strict';

  const DEBUG = true;
  let currentTicker = null;
  let widgetInstance = null;
  let extensionValid = true;

  /**
   * Log helper
   */
  function log(...args) {
    if (DEBUG) {
      console.log('[Kalshi EV Content]', ...args);
    }
  }

  /**
   * Check if extension context is still valid
   */
  function isExtensionValid() {
    try {
      // This will throw if extension context is invalidated
      return chrome.runtime && chrome.runtime.id;
    } catch (e) {
      return false;
    }
  }

  /**
   * Extract market info from URL
   * URL format: https://kalshi.com/markets/{series}/{name}/{event_ticker}
   * @returns {Object|null} Object with urlPath and ticker
   */
  function getMarketFromUrl() {
    const path = window.location.pathname;

    // Check if we're on a markets page
    if (!path.startsWith('/markets/')) {
      return null;
    }

    // Extract the event ticker (last segment of URL)
    const segments = path.split('/').filter(s => s);
    if (segments.length < 2) {
      return null;
    }

    // Last segment is the event ticker
    const eventTicker = segments[segments.length - 1].toUpperCase();

    return {
      urlPath: path,
      ticker: eventTicker
    };
  }

  /**
   * Initialize the widget
   */
  function initWidget() {
    if (widgetInstance) return;

    // Create widget container
    const widget = document.createElement('div');
    widget.id = 'kalshi-ev-widget';
    widget.className = 'kalshi-ev-widget';
    widget.innerHTML = `
      <div class="kalshi-ev-header">
        <span class="kalshi-ev-title">📊 EV Calculator</span>
        <div class="kalshi-ev-controls">
          <button class="kalshi-ev-refresh" title="Refresh">↻</button>
          <button class="kalshi-ev-minimize" title="Minimize">−</button>
        </div>
      </div>
      <div class="kalshi-ev-content">
        <div class="kalshi-ev-loading">Loading...</div>
      </div>
      <div class="kalshi-ev-calc-container"></div>
      <div class="kalshi-ev-footer">
        <span class="kalshi-ev-status">Initializing...</span>
      </div>
    `;

    document.body.appendChild(widget);
    widgetInstance = widget;

    // Add event listeners
    const minimizeBtn = widget.querySelector('.kalshi-ev-minimize');
    const refreshBtn = widget.querySelector('.kalshi-ev-refresh');

    minimizeBtn.addEventListener('click', () => {
      widget.classList.toggle('minimized');
      minimizeBtn.textContent = widget.classList.contains('minimized') ? '+' : '−';
    });

    refreshBtn.addEventListener('click', () => {
      if (!isExtensionValid()) {
        showReloadMessage();
        return;
      }
      // Force refresh = fetch fresh data from API
      fetchEV(currentTicker, true);
    });

    // Initialize Calculator+ panel
    const calcContainer = widget.querySelector('.kalshi-ev-calc-container');
    if (window.CalculatorPlus && calcContainer) {
      window.CalculatorPlus.init(calcContainer);
    }

    // Make widget draggable
    makeDraggable(widget);

    log('Widget initialized');
  }

  /**
   * Show message to reload the page
   */
  function showReloadMessage() {
    if (!widgetInstance) return;

    extensionValid = false;
    const content = widgetInstance.querySelector('.kalshi-ev-content');
    const status = widgetInstance.querySelector('.kalshi-ev-status');

    content.innerHTML = `
      <div class="kalshi-ev-error">
        <span class="error-icon">🔄</span>
        <span class="error-message">Extension updated. Please refresh this page.</span>
      </div>
      <button class="kalshi-ev-reload-btn" style="
        margin-top: 12px;
        padding: 10px 16px;
        background: linear-gradient(135deg, #3b82f6 0%, #6366f1 100%);
        color: white;
        border: none;
        border-radius: 8px;
        cursor: pointer;
        font-size: 13px;
        width: 100%;
      ">Refresh Page</button>
    `;
    status.textContent = 'Extension reloaded';

    // Add reload button handler
    const reloadBtn = content.querySelector('.kalshi-ev-reload-btn');
    if (reloadBtn) {
      reloadBtn.addEventListener('click', () => {
        window.location.reload();
      });
    }
  }

  /**
   * Make an element draggable
   */
  function makeDraggable(element) {
    const header = element.querySelector('.kalshi-ev-header');
    let isDragging = false;
    let offsetX, offsetY;

    header.addEventListener('mousedown', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      isDragging = true;
      offsetX = e.clientX - element.getBoundingClientRect().left;
      offsetY = e.clientY - element.getBoundingClientRect().top;
      header.style.cursor = 'grabbing';
    });

    document.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const x = e.clientX - offsetX;
      const y = e.clientY - offsetY;
      element.style.left = `${x}px`;
      element.style.top = `${y}px`;
      element.style.right = 'auto';
    });

    document.addEventListener('mouseup', () => {
      isDragging = false;
      header.style.cursor = 'grab';
    });
  }

  /**
   * Update widget content with EV data
   */
  function updateWidget(data) {
    if (!widgetInstance) return;

    const content = widgetInstance.querySelector('.kalshi-ev-content');
    const status = widgetInstance.querySelector('.kalshi-ev-status');

    if (data.error) {
      content.innerHTML = `
        <div class="kalshi-ev-error">
          <span class="error-icon">⚠️</span>
          <span class="error-message">${data.error}</span>
        </div>
      `;
      status.textContent = 'Error';
      return;
    }

    const market = data.market;
    const analysis = data.analysis;

    if (!market) {
      content.innerHTML = `<div class="kalshi-ev-no-data">No market data</div>`;
      status.textContent = 'No data';
      return;
    }

    // Detect if this is a LIVE game
    const isLiveGame = detectLiveGame();

    // Build LIVE warning if applicable
    let liveWarning = '';
    if (isLiveGame && analysis?.hasMatch) {
      liveWarning = `
        <div class="kalshi-ev-live-warning">
          <span class="live-badge">⚠️ LIVE GAME</span>
          <span class="live-text">Sportsbook odds are pre-game (stale). Live odds require higher API tier. Best for non-live games.</span>
        </div>
      `;
    }

    // Build low liquidity warning - only if volume data exists and is truly low
    let liquidityWarning = '';
    const volume = market.volume;
    const LOW_VOLUME_THRESHOLD = 10000; // $10,000
    // Only show warning if volume is explicitly set and low (not if undefined/null)
    if (typeof volume === 'number' && volume < LOW_VOLUME_THRESHOLD && volume >= 0) {
      if (volume === 0) {
        liquidityWarning = `
          <div class="kalshi-ev-liquidity-warning">
            <span class="liquidity-icon">⚠️</span>
            <span class="liquidity-text">Very low activity. Check orderbook before trading.</span>
          </div>
        `;
      } else {
        liquidityWarning = `
          <div class="kalshi-ev-liquidity-warning">
            <span class="liquidity-icon">📊</span>
            <span class="liquidity-text">Low liquidity market ($${(volume).toLocaleString()} vol). Limit orders may take longer to fill.</span>
          </div>
        `;
      }
    }

    // Build match info
    let matchInfo = '';
    if (analysis?.hasMatch) {
      matchInfo = `
        <div class="kalshi-ev-match">
          <span class="match-label">✓ MATCHED</span>
          <span class="match-value">${analysis.oddsGame?.homeTeam} vs ${analysis.oddsGame?.awayTeam}</span>
        </div>
      `;
    } else if (analysis?.message) {
      matchInfo = `
        <div class="kalshi-ev-no-match">
          <span class="no-match-icon">ℹ️</span>
          <span class="no-match-text">${analysis.message}</span>
        </div>
      `;
    }

    /**
     * Detect if current page shows a LIVE game
     */
    function detectLiveGame() {
      // Check for LIVE indicators on Kalshi page
      const pageText = document.body?.innerText || '';
      const hasLiveIndicator = pageText.includes('LIVE') ||
        pageText.includes('In Progress') ||
        document.querySelector('[class*="live"]') !== null;
      return hasLiveIndicator;
    }

    // Build clearer outcomes display
    let outcomesHtml = '';

    if (market.type === 'multi' && market.outcomes && market.outcomes.length > 0) {
      // Multi-outcome market (team vs team)
      const hasMatch = analysis?.hasMatch;
      const sportsbookData = analysis?.sportsbookData;

      outcomesHtml = `<div class="kalshi-ev-outcomes">`;

      // Track best EV for highlighting
      let bestEV = -Infinity;
      let bestIdx = -1;
      const outcomeData = [];

      // First pass: calculate EV for each outcome by matching team names
      // FILTER: Skip outcomes that are essentially ruled (100¢ or ≤1¢)
      market.outcomes.forEach((outcome, idx) => {
        const kalshiPrice = outcome.price;
        const priceCents = kalshiPrice * 100;

        // Skip ruled/decided outcomes (100% or 0-1%)
        if (priceCents >= 99 || priceCents <= 1) {
          return; // Skip this outcome
        }

        const kalshiTeamName = (outcome.title || '').toLowerCase();

        let sportsbookProb = null;
        let evPercent = null;
        let isPositiveEV = false;

        // Match Kalshi team name to sportsbook team name
        if (hasMatch && sportsbookData) {
          // Check if this Kalshi team matches the home or away team
          if (kalshiTeamName.includes(sportsbookData.homeTeam) ||
            sportsbookData.homeTeam.includes(kalshiTeamName.split(' ')[0])) {
            sportsbookProb = sportsbookData.homeProb;
          } else if (kalshiTeamName.includes(sportsbookData.awayTeam) ||
            sportsbookData.awayTeam.includes(kalshiTeamName.split(' ')[0])) {
            sportsbookProb = sportsbookData.awayProb;
          }

          // Calculate EV if we found a match
          if (sportsbookProb !== null) {
            const profitIfWin = 1 - kalshiPrice;
            const lossIfLose = kalshiPrice;
            const ev = (sportsbookProb * profitIfWin) - ((1 - sportsbookProb) * lossIfLose);
            evPercent = (ev / kalshiPrice) * 100;
            isPositiveEV = ev > 0;

            if (evPercent > bestEV) {
              bestEV = evPercent;
              bestIdx = outcomeData.length; // Use current length as index
            }
          }
        }

        outcomeData.push({
          title: outcome.title || 'Unknown',
          price: kalshiPrice,
          priceCents: priceCents.toFixed(0),
          sportsbookProb: sportsbookProb ? (sportsbookProb * 100).toFixed(0) : null,
          evPercent: evPercent,
          isPositiveEV: isPositiveEV
        });
      });

      // Sort outcomes by price (highest = most likely first)
      outcomeData.sort((a, b) => b.price - a.price);

      // Re-find best EV index after sorting
      bestIdx = -1;
      outcomeData.forEach((data, idx) => {
        if (data.evPercent !== null && data.evPercent === bestEV && data.isPositiveEV) {
          bestIdx = idx;
        }
      });

      // Second pass: render outcomes
      outcomeData.forEach((data, idx) => {
        const isBest = idx === bestIdx && data.isPositiveEV;

        outcomesHtml += `
          <div class="ev-outcome-row ${isBest ? 'best-pick' : ''}">
            <div class="outcome-main">
              ${isBest ? '<span class="best-badge">✓ BUY YES</span>' : ''}
              <span class="outcome-name">${data.title}</span>
            </div>
            <div class="outcome-stats">
              <span class="outcome-price kalshi-price">${data.priceCents}¢</span>
              ${data.sportsbookProb ? `<span class="sportsbook-prob">→ ${data.sportsbookProb}%</span>` : ''}
              ${data.evPercent !== null ? `
                <span class="outcome-ev ${data.isPositiveEV ? 'positive' : 'negative'}">
                  ${data.isPositiveEV ? '+' : ''}${data.evPercent.toFixed(1)}%
                </span>
              ` : ''}
            </div>
          </div>
        `;
      });

      outcomesHtml += `</div>`;
    } else {
      // Binary Yes/No market
      const yesPrice = market.yesPrice || 0.5;
      const noPrice = market.noPrice || (1 - yesPrice);

      outcomesHtml = `
        <div class="kalshi-ev-results">
          <div class="ev-outcome-row">
            <div class="outcome-main">
              <span class="outcome-name">YES</span>
            </div>
            <div class="outcome-stats">
              <span class="outcome-price">${(yesPrice * 100).toFixed(0)}¢</span>
            </div>
          </div>
          <div class="ev-outcome-row">
            <div class="outcome-main">
              <span class="outcome-name">NO</span>
            </div>
            <div class="outcome-stats">
              <span class="outcome-price">${(noPrice * 100).toFixed(0)}¢</span>
            </div>
          </div>
        </div>
      `;
    }

    // Combine all sections
    content.innerHTML = `
      ${liveWarning}
      ${liquidityWarning}
      ${matchInfo}
      ${outcomesHtml}
    `;

    // Pass market data to Calculator+ for custom EV calculations
    if (window.CalculatorPlus && analysis?.sportsbookData) {
      const outcomes = market.outcomes || [];
      if (outcomes.length > 0) {
        const sportsbookData = analysis.sportsbookData;

        // Build teams array with name and sportsbook probability for each team
        const teams = outcomes.map(outcome => {
          const teamName = (outcome.title || '').toLowerCase();
          let sportsbookProb = null;

          // Match team name to sportsbook data
          if (teamName.includes(sportsbookData.homeTeam) ||
            sportsbookData.homeTeam.includes(teamName.split(' ')[0])) {
            sportsbookProb = sportsbookData.homeProb;
          } else if (teamName.includes(sportsbookData.awayTeam) ||
            sportsbookData.awayTeam.includes(teamName.split(' ')[0])) {
            sportsbookProb = sportsbookData.awayProb;
          }

          return {
            name: outcome.title,
            currentPrice: outcome.price,
            sportsbookProb: sportsbookProb
          };
        });

        window.CalculatorPlus.setMarketData({ teams });
      }
    }

    // Update status
    const demoLabel = data.demoMode ? ' [DEMO]' : '';
    const cacheLabel = data.cacheHit ? ' (cached)' : '';
    status.textContent = `Updated ${new Date().toLocaleTimeString()}${demoLabel}${cacheLabel}`;
  }

  /**
   * Fetch EV calculation from background script
   */
  async function fetchEV(marketInfo, forceRefresh = false) {
    if (!marketInfo || !marketInfo.urlPath) {
      log('No market info to fetch');
      return;
    }

    // Check if extension context is still valid
    if (!isExtensionValid()) {
      log('Extension context invalidated');
      showReloadMessage();
      return;
    }

    log('Fetching EV for:', marketInfo, 'forceRefresh:', forceRefresh);

    // Show loading state
    if (widgetInstance) {
      const content = widgetInstance.querySelector('.kalshi-ev-content');
      content.innerHTML = forceRefresh
        ? '<div class="kalshi-ev-loading">Fetching fresh odds...</div>'
        : '<div class="kalshi-ev-loading">Calculating EV...</div>';
    }

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'GET_MARKET_EV',
        urlPath: marketInfo.urlPath,
        ticker: marketInfo.ticker,
        forceRefresh: forceRefresh  // Tell service worker to skip cache
      });

      log('Received response:', response);
      updateWidget(response);
    } catch (error) {
      log('Error fetching EV:', error);

      // Check if it's an extension context error
      if (error.message && error.message.includes('Extension context invalidated')) {
        showReloadMessage();
      } else {
        updateWidget({ error: error.message || 'Failed to fetch EV data' });
      }
    }
  }

  /**
   * Handle URL changes (SPA navigation)
   */
  function handleNavigation() {
    // Check if extension is still valid
    if (!isExtensionValid()) {
      if (widgetInstance) {
        showReloadMessage();
      }
      return;
    }

    const marketInfo = getMarketFromUrl();
    const newTicker = marketInfo?.ticker || null;

    if (newTicker !== currentTicker) {
      log('Market changed:', currentTicker, '->', newTicker);
      currentTicker = newTicker;

      if (marketInfo) {
        initWidget();
        fetchEV(marketInfo);
      } else if (widgetInstance) {
        widgetInstance.remove();
        widgetInstance = null;
      }
    }
  }

  /**
   * Set up observers for SPA navigation
   */
  function setupObservers() {
    // Watch for URL changes
    let lastUrl = window.location.href;

    const observer = new MutationObserver(() => {
      if (window.location.href !== lastUrl) {
        lastUrl = window.location.href;
        handleNavigation();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    // Also listen to popstate for back/forward navigation
    window.addEventListener('popstate', handleNavigation);

    log('Observers set up');
  }

  /**
   * Initialize the content script
   */
  function init() {
    log('Initializing content script');

    // Check if extension is valid before starting
    if (!isExtensionValid()) {
      log('Extension context not valid at init');
      return;
    }

    // Initial check
    handleNavigation();

    // Set up navigation observers
    setupObservers();
  }

  // Wait for DOM to be ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
