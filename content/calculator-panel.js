/**
 * Calculator+ Panel
 * Expandable panel with profit calculator and team selection
 */

(function () {
  'use strict';

  // Default settings
  const DEFAULT_SETTINGS = {
    buyPrice: 50,
    quantity: 100,
    selectedTeamIndex: 0
  };

  let panelSettings = { ...DEFAULT_SETTINGS };
  let currentMarketData = null;
  let availableTeams = [];

  /**
   * Create the Calculator+ panel HTML
   */
  function createCalculatorPanel() {
    const panel = document.createElement('div');
    panel.className = 'calc-plus-panel collapsed';
    panel.innerHTML = `
      <div class="calc-plus-header">
        <span class="calc-plus-toggle">▶</span>
        <span class="calc-plus-title">ORDER SIMULATOR</span>
      </div>
      <div class="calc-plus-content">
        <!-- Profit Calculator Section -->
        <div class="calc-section">
          <div class="calc-section-title">PROFIT CALCULATOR</div>
          
          <div class="calc-input-row">
            <label>Team:</label>
            <select id="calc-team-select">
              <option value="0">Loading...</option>
            </select>
          </div>
          
          <div class="calc-input-row">
            <label>Your Buy Price:</label>
            <div class="calc-input-group">
              <input type="number" id="calc-buy-price" value="${panelSettings.buyPrice}" min="1" max="99" step="1">
              <span class="calc-input-suffix">¢</span>
            </div>
          </div>
          <div class="calc-input-row">
            <label>Quantity:</label>
            <div class="calc-input-group">
              <input type="number" id="calc-quantity" value="${panelSettings.quantity}" min="1" max="10000" step="1">
              <span class="calc-input-suffix">contracts</span>
            </div>
          </div>
          <div class="calc-results profit-results">
            <div class="calc-result-row positive">
              <span>If Win:</span>
              <span id="calc-profit-win">$0.00</span>
            </div>
            <div class="calc-result-row negative">
              <span>If Lose:</span>
              <span id="calc-profit-lose">-$0.00</span>
            </div>
            <div class="calc-result-row neutral">
              <span>EV at this price:</span>
              <span id="calc-ev-custom">N/A</span>
            </div>
            <div class="calc-result-row">
              <span>Sportsbook odds:</span>
              <span id="calc-sportsbook-odds">N/A</span>
            </div>
          </div>
        </div>

        <!-- Info/Warning -->
        <div id="calc-info-message" class="calc-disclaimer">
          <span class="disclaimer-icon">💡</span>
          <span class="disclaimer-text">Select the team you want to buy YES on, enter your limit order price, and see your estimated profit.</span>
        </div>
      </div>
    `;

    return panel;
  }

  /**
   * Initialize panel listeners
   */
  function initPanelListeners(panel) {
    const header = panel.querySelector('.calc-plus-header');
    const toggle = panel.querySelector('.calc-plus-toggle');

    // Toggle expand/collapse
    header.addEventListener('click', () => {
      const isCollapsed = panel.classList.contains('collapsed');
      panel.classList.toggle('collapsed');
      toggle.textContent = isCollapsed ? '▼' : '▶';
    });

    // Input change listeners
    const teamSelect = panel.querySelector('#calc-team-select');
    const buyPriceInput = panel.querySelector('#calc-buy-price');
    const quantityInput = panel.querySelector('#calc-quantity');

    [teamSelect, buyPriceInput, quantityInput].forEach(el => {
      el.addEventListener('input', () => {
        updateSettings();
        recalculate(panel);
        saveSettings();
      });
    });
  }

  /**
   * Update settings from inputs
   */
  function updateSettings() {
    const teamSelect = document.getElementById('calc-team-select');
    const buyPrice = document.getElementById('calc-buy-price');
    const quantity = document.getElementById('calc-quantity');

    if (teamSelect) panelSettings.selectedTeamIndex = parseInt(teamSelect.value) || 0;
    if (buyPrice) panelSettings.buyPrice = parseFloat(buyPrice.value) || 50;
    if (quantity) panelSettings.quantity = parseInt(quantity.value) || 100;
  }

  /**
   * Recalculate all values
   */
  function recalculate(panel) {
    const buyPrice = panelSettings.buyPrice / 100; // Convert cents to dollars
    const quantity = panelSettings.quantity;

    // Calculate cost and potential returns
    const totalCost = buyPrice * quantity;
    const profitIfWin = (1 - buyPrice) * quantity;
    const lossIfLose = totalCost;

    // Get sportsbook probability for the selected team
    let customEV = 0;
    let sportsbookProb = null;

    if (currentMarketData && availableTeams.length > panelSettings.selectedTeamIndex) {
      const selectedTeam = availableTeams[panelSettings.selectedTeamIndex];
      if (selectedTeam && selectedTeam.sportsbookProb) {
        sportsbookProb = selectedTeam.sportsbookProb;
        const ev = (sportsbookProb * profitIfWin) - ((1 - sportsbookProb) * lossIfLose);
        customEV = (ev / totalCost) * 100;
      }
    }

    // Update display
    updateDisplay(panel, {
      profitIfWin,
      lossIfLose,
      customEV,
      sportsbookProb
    });
  }

  /**
   * Update display values
   */
  function updateDisplay(panel, values) {
    const formatMoney = (val) => {
      if (val >= 0) return `$${val.toFixed(2)}`;
      return `-$${Math.abs(val).toFixed(2)}`;
    };

    const elProfit = panel.querySelector('#calc-profit-win');
    const elLoss = panel.querySelector('#calc-profit-lose');
    const elEV = panel.querySelector('#calc-ev-custom');
    const elSportsbook = panel.querySelector('#calc-sportsbook-odds');

    if (elProfit) elProfit.textContent = formatMoney(values.profitIfWin);
    if (elLoss) elLoss.textContent = `-${formatMoney(values.lossIfLose)}`;
    if (elEV) {
      if (values.sportsbookProb !== null) {
        elEV.textContent = `${values.customEV >= 0 ? '+' : ''}${values.customEV.toFixed(1)}%`;
        elEV.className = values.customEV >= 0 ? 'positive' : 'negative';
      } else {
        elEV.textContent = 'N/A';
        elEV.className = '';
      }
    }
    if (elSportsbook) {
      if (values.sportsbookProb !== null) {
        elSportsbook.textContent = `${(values.sportsbookProb * 100).toFixed(0)}%`;
        elSportsbook.className = 'neutral';
      } else {
        elSportsbook.textContent = 'N/A';
        elSportsbook.className = '';
      }
    }
  }

  /**
   * Update team selector dropdown
   */
  function updateTeamSelector(panel) {
    const teamSelect = panel.querySelector('#calc-team-select');
    if (!teamSelect) return;

    teamSelect.innerHTML = '';

    if (availableTeams.length === 0) {
      teamSelect.innerHTML = '<option value="0">No teams available</option>';
      return;
    }

    availableTeams.forEach((team, idx) => {
      const option = document.createElement('option');
      option.value = idx;
      option.textContent = team.name;
      if (idx === panelSettings.selectedTeamIndex) {
        option.selected = true;
      }
      teamSelect.appendChild(option);
    });
  }

  /**
   * Save settings to Chrome storage
   */
  async function saveSettings() {
    try {
      await chrome.storage.local.set({ calculatorPlusSettings: panelSettings });
    } catch (e) {
      console.log('[CalcPlus] Could not save settings:', e);
    }
  }

  /**
   * Load settings from Chrome storage
   */
  async function loadSettings() {
    try {
      const result = await chrome.storage.local.get('calculatorPlusSettings');
      if (result.calculatorPlusSettings) {
        panelSettings = { ...DEFAULT_SETTINGS, ...result.calculatorPlusSettings };
      }
    } catch (e) {
      console.log('[CalcPlus] Could not load settings:', e);
    }
  }

  /**
   * Set current market data for EV calculations
   * @param {Object} data - Contains teams array with name, price, sportsbookProb for each team
   */
  function setMarketData(data) {
    currentMarketData = data;

    // Update available teams from data
    if (data && data.teams) {
      availableTeams = data.teams;
    } else {
      availableTeams = [];
    }

    // Update UI
    const panel = document.querySelector('.calc-plus-panel');
    if (panel) {
      updateTeamSelector(panel);
      updateInfoMessage(panel);
      recalculate(panel);
    }
  }

  /**
   * Update the info/warning message based on data availability
   */
  function updateInfoMessage(panel) {
    const infoEl = panel.querySelector('#calc-info-message');
    if (!infoEl) return;

    // Check if we have sportsbook data for any team
    const hasSportsbookData = availableTeams.some(t => t.sportsbookProb !== null);

    if (availableTeams.length === 0) {
      infoEl.innerHTML = `
        <span class="disclaimer-icon">⚠️</span>
        <span class="disclaimer-text warning-text">No team data available for this market.</span>
      `;
    } else if (!hasSportsbookData) {
      infoEl.innerHTML = `
        <span class="disclaimer-icon">ℹ️</span>
        <span class="disclaimer-text">No sportsbook odds found. Showing profit calculator only (EV unavailable).</span>
      `;
    } else {
      infoEl.innerHTML = `
        <span class="disclaimer-icon">💡</span>
        <span class="disclaimer-text">Select the team you want to buy YES on, enter your limit order price, and see your estimated profit.</span>
      `;
    }
  }

  /**
   * Initialize the Calculator+ panel
   */
  async function init(containerElement) {
    await loadSettings();
    const panel = createCalculatorPanel();
    containerElement.appendChild(panel);
    initPanelListeners(panel);
    recalculate(panel);
    return panel;
  }

  // Export for use in content-script
  window.CalculatorPlus = {
    init,
    setMarketData,
    recalculate
  };

})();
