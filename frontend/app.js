const API_BASE_URL = '/api/v1';
const TICKERS_LIMIT = 10;
const PRICE_CACHE_TTL_MS = 30000;

let currentSymbol = 'BTC-USDT';
let currentBar = '1H';
let authMode = 'login';
let tickersCache = [];
let currentOffset = 0;
let totalTickers = 0;
let currentSymbolPrice = null;
let priceCache = new Map();
let sessionExpiredNotified = false;
let candlesRequestId = 0;
let tickersLoading = false;

let symbolChangeHandler = null;
let tickersUpdatedHandler = null;
let tradingRefreshHandler = null;
let tradingResetHandler = null;

const guestControls = document.getElementById('guest-controls');
const userControls = document.getElementById('user-controls');
const headerUserEmail = document.getElementById('header-user-email');
const authModal = document.getElementById('auth-modal');
const modalTitle = document.getElementById('modal-title');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const authForm = document.getElementById('auth-form');
const authPassword = document.getElementById('password');
const errorBox = document.getElementById('error-box');

const portfolioGuest = document.getElementById('portfolio-guest');
const portfolioContent = document.getElementById('portfolio-content');
const portfolioUpdated = document.getElementById('portfolio-updated');
const refreshPortfolioBtn = document.getElementById('refresh-portfolio-btn');
const ordersGuest = document.getElementById('orders-guest');
const ordersContent = document.getElementById('orders-content');
const ordersUpdated = document.getElementById('orders-updated');
const refreshOrdersBtn = document.getElementById('refresh-orders-btn');
const orderLoginGate = document.getElementById('order-login-gate');
const orderForm = document.getElementById('order-form');

const prevPageBtn = document.getElementById('prev-page-btn');
const nextPageBtn = document.getElementById('next-page-btn');
const paginationInfo = document.getElementById('pagination-info');

const chartContainer = document.getElementById('chart-container');
let chart = null;
let candleSeries = null;

if (window.LightweightCharts && chartContainer) {
  chart = LightweightCharts.createChart(chartContainer, {
    layout: {
      background: { color: '#131c31' },
      textColor: '#94a3b8',
    },
    grid: {
      vertLines: { color: '#1e293b' },
      horzLines: { color: '#1e293b' },
    },
    timeScale: {
      borderColor: '#1e293b',
      timeVisible: true,
      secondsVisible: false,
    },
    rightPriceScale: {
      borderColor: '#1e293b',
    },
    autoSize: true,
  });

  candleSeries = chart.addCandlestickSeries({
    upColor: '#22c55e',
    downColor: '#ef4444',
    borderVisible: false,
    wickUpColor: '#22c55e',
    wickDownColor: '#ef4444',
  });
}

function getToken() {
  return localStorage.getItem('access_token');
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => {
    const map = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[character];
  });
}

function showError(message) {
  if (!message) {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
    return;
  }
  errorBox.textContent = message;
  errorBox.classList.remove('hidden');
}

function parseErrorDetail(data, status) {
  if (status === 429) return 'Слишком много попыток! Подождите минуту.';
  if (!data || !data.detail) return `Ошибка сервера (код ${status})`;
  if (Array.isArray(data.detail)) {
    return data.detail.map((err) => `${err.loc.at(-1)}: ${err.msg}`).join('; ');
  }
  return data.detail;
}

function formatPrice(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  if (num >= 100) {
    return num.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (num >= 1) {
    return num.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  }
  if (num >= 0.01) {
    return num.toLocaleString('en-US', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 6,
    });
  }
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 6,
    maximumFractionDigits: 8,
  });
}

function applyAuthUI(loggedIn) {
  guestControls.classList.toggle('hidden', loggedIn);
  userControls.classList.toggle('hidden', !loggedIn);

  portfolioGuest.classList.toggle('hidden', loggedIn);
  portfolioContent.classList.toggle('hidden', !loggedIn);
  ordersGuest.classList.toggle('hidden', loggedIn);
  ordersContent.classList.toggle('hidden', !loggedIn);
  orderLoginGate.classList.toggle('hidden', loggedIn);
  orderForm.classList.toggle('hidden', !loggedIn);

  refreshPortfolioBtn.disabled = !loggedIn;
  refreshOrdersBtn.disabled = !loggedIn;

  if (!loggedIn) {
    headerUserEmail.textContent = '';
    portfolioUpdated.textContent = 'Войдите, чтобы увидеть балансы';
    ordersUpdated.textContent = '';
    if (tradingResetHandler) tradingResetHandler();
  }
}

function handleSessionExpired() {
  localStorage.removeItem('access_token');

  if (sessionExpiredNotified) {
    applyAuthUI(false);
    return;
  }

  sessionExpiredNotified = true;
  applyAuthUI(false);
  openAuthModal('login');
  showError('Сессия истекла. Войдите снова.');
}

function openAuthModal(mode) {
  authMode = mode;
  showError(null);
  authForm.reset();

  if (mode === 'login') {
    modalTitle.textContent = 'Вход в аккаунт';
    authSubmitBtn.textContent = 'Sign In';
    authPassword.autocomplete = 'current-password';
  } else {
    modalTitle.textContent = 'Регистрация';
    authSubmitBtn.textContent = 'Sign Up';
    authPassword.autocomplete = 'new-password';
  }

  authModal.classList.remove('hidden');
}

function closeAuthModal() {
  authModal.classList.add('hidden');
  showError(null);
}

document.getElementById('open-login-btn').addEventListener('click', () => openAuthModal('login'));
document.getElementById('open-register-btn').addEventListener('click', () => openAuthModal('register'));
document.getElementById('portfolio-login-btn').addEventListener('click', () => openAuthModal('login'));
document.getElementById('orders-login-btn').addEventListener('click', () => openAuthModal('login'));
document.getElementById('order-login-btn').addEventListener('click', () => openAuthModal('login'));
document.getElementById('close-modal-btn').addEventListener('click', closeAuthModal);

authModal.addEventListener('click', (event) => {
  if (event.target === authModal) closeAuthModal();
});

async function checkAuthStatus() {
  const token = getToken();

  if (!token) {
    applyAuthUI(false);
    return false;
  }

  applyAuthUI(true);

  try {
    const response = await fetch(`${API_BASE_URL}/users/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (response.status === 401) {
      handleSessionExpired();
      return false;
    }

    if (!response.ok) return true;

    const user = await response.json();
    headerUserEmail.textContent = user.email;
    return true;
  } catch {
    return true;
  }
}

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  showError(null);

  const email = document.getElementById('email').value.trim();
  const password = authPassword.value;

  authSubmitBtn.disabled = true;

  try {
    const response = await fetch(`${API_BASE_URL}/auth/${authMode}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      showError(parseErrorDetail(data, response.status));
      return;
    }

    localStorage.setItem('access_token', data.access_token);
    sessionExpiredNotified = false;
    closeAuthModal();
    await checkAuthStatus();

    if (tradingRefreshHandler) {
      await tradingRefreshHandler();
    }
  } catch {
    showError('Сетевая ошибка');
  } finally {
    authSubmitBtn.disabled = false;
  }
});

document.getElementById('logout-btn').addEventListener('click', () => {
  localStorage.removeItem('access_token');
  sessionExpiredNotified = false;
  applyAuthUI(false);
});

function cacheTickerPrices() {
  tickersCache.forEach((ticker) => {
    const price = Number(ticker.last_price);
    if (Number.isFinite(price) && price > 0) {
      priceCache.set(ticker.symbol, { price, ts: Date.now() });
    }
  });
}

async function getSymbolPrice(symbol, force = false) {
  if (!symbol) return null;
  if (symbol === 'USDT') return 1;

  const cached = priceCache.get(symbol);
  if (!force && cached && Date.now() - cached.ts < PRICE_CACHE_TTL_MS) {
    return cached.price;
  }

  const ticker = tickersCache.find((item) => item.symbol === symbol);
  if (ticker) {
    const price = Number(ticker.last_price);
    if (Number.isFinite(price) && price > 0) {
      priceCache.set(symbol, { price, ts: Date.now() });
      return price;
    }
  }

  try {
    const response = await fetch(
      `${API_BASE_URL}/market/price?symbol=${encodeURIComponent(symbol)}`
    );

    if (!response.ok) {
      return cached ? cached.price : null;
    }

    const raw = await response.json();
    const price = Number(raw);

    if (!Number.isFinite(price) || price <= 0) {
      return cached ? cached.price : null;
    }

    priceCache.set(symbol, { price, ts: Date.now() });
    return price;
  } catch {
    return cached ? cached.price : null;
  }
}

async function updateActiveHeader() {
  document.getElementById('active-symbol').textContent = currentSymbol;

  const priceEl = document.getElementById('active-price');
  const changeEl = document.getElementById('active-change');
  const ticker = tickersCache.find((item) => item.symbol === currentSymbol);

  if (ticker) {
    const price = Number(ticker.last_price);
    const change = Number(ticker.price_change_24h);
    currentSymbolPrice = price;
    priceEl.textContent = `$${formatPrice(price)}`;
    changeEl.textContent = `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`;
    changeEl.className = `change-tag ${change >= 0 ? 'positive' : 'negative'}`;
    return;
  }

  const price = await getSymbolPrice(currentSymbol);
  currentSymbolPrice = price;

  if (price != null) {
    priceEl.textContent = `$${formatPrice(price)}`;
  } else {
    priceEl.textContent = '—';
  }

  changeEl.textContent = '';
  changeEl.className = 'change-tag';
}

function updatePaginationControls() {
  if (totalTickers === 0) {
    paginationInfo.textContent = '0 из 0';
    prevPageBtn.disabled = true;
    nextPageBtn.disabled = true;
    return;
  }

  const from = currentOffset + 1;
  const to = Math.min(currentOffset + tickersCache.length, totalTickers);
  paginationInfo.textContent = `${from}–${to} из ${totalTickers}`;

  prevPageBtn.disabled = currentOffset === 0;
  nextPageBtn.disabled = currentOffset + TICKERS_LIMIT >= totalTickers;
}

function renderTickers(tickers) {
  const listEl = document.getElementById('tickers-list');
  listEl.innerHTML = '';

  if (!tickers.length) {
    listEl.innerHTML = '<div class="loading">Нет доступных котировок</div>';
    return;
  }

  tickers.forEach((ticker) => {
    const change = Number(ticker.price_change_24h);
    const sign = change >= 0 ? '+' : '';
    const colorClass = change >= 0 ? 'text-up' : 'text-down';
    const volume = Number(ticker.volume_24h_usdt);

    const item = document.createElement('div');
    item.className = `ticker-item ${ticker.symbol === currentSymbol ? 'active' : ''}`;
    item.innerHTML = `
      <div>
        <div class="ticker-name">
          ${escapeHtml(ticker.base_currency)}
          <span class="ticker-quote">/ USDT</span>
        </div>
        <div class="ticker-sub">Vol $${(volume / 1e6).toFixed(1)}M</div>
      </div>
      <div class="ticker-right">
        <div class="ticker-price">$${formatPrice(ticker.last_price)}</div>
        <div class="ticker-change ${colorClass}">${sign}${change.toFixed(2)}%</div>
      </div>
    `;

    item.addEventListener('click', () => selectSymbol(ticker.symbol));
    listEl.appendChild(item);
  });
}

function selectSymbol(symbol) {
  const nextSymbol = String(symbol).trim().toUpperCase();
  if (!nextSymbol || nextSymbol === currentSymbol) return;

  currentSymbol = nextSymbol;
  currentSymbolPrice = null;

  updateActiveHeader();
  renderTickers(tickersCache);
  loadCandles(true);

  if (symbolChangeHandler) {
    symbolChangeHandler(currentSymbol);
  }
}

async function loadTickers() {
  if (tickersLoading) return;
  tickersLoading = true;

  try {
    const response = await fetch(
      `${API_BASE_URL}/market/tickers?limit=${TICKERS_LIMIT}&offset=${currentOffset}`
    );

    if (!response.ok) return;

    const page = await response.json();
    tickersCache = Array.isArray(page.items) ? page.items : [];
    totalTickers = Number(page.total) || 0;

    cacheTickerPrices();
    updateActiveHeader();
    renderTickers(tickersCache);
    updatePaginationControls();

    if (tickersUpdatedHandler) {
      tickersUpdatedHandler();
    }
  } catch {
  } finally {
    tickersLoading = false;
  }
}

prevPageBtn.addEventListener('click', () => {
  if (currentOffset === 0) return;
  currentOffset = Math.max(0, currentOffset - TICKERS_LIMIT);
  loadTickers();
});

nextPageBtn.addEventListener('click', () => {
  if (currentOffset + TICKERS_LIMIT >= totalTickers) return;
  currentOffset += TICKERS_LIMIT;
  loadTickers();
});

function getPriceFormat(price) {
  if (price >= 100) return { type: 'price', precision: 2, minMove: 0.01 };
  if (price >= 1) return { type: 'price', precision: 4, minMove: 0.0001 };
  if (price >= 0.01) return { type: 'price', precision: 6, minMove: 0.000001 };
  return { type: 'price', precision: 8, minMove: 0.00000001 };
}

async function loadCandles(fitContent = false) {
  if (!candleSeries || !chart) return;

  const requestId = ++candlesRequestId;
  const symbolToLoad = currentSymbol;

  if (fitContent) {
    candleSeries.setData([]);
  }

  try {
    const response = await fetch(
      `${API_BASE_URL}/market/candles?symbol=${encodeURIComponent(symbolToLoad)}&bar=${currentBar}&limit=120`
    );

    if (!response.ok || requestId !== candlesRequestId) return;

    const raw = await response.json();
    if (!Array.isArray(raw) || !raw.length || requestId !== candlesRequestId) return;

    const formatted = raw
      .map((candle) => ({
        time: Number(candle.time),
        open: Number(candle.open),
        high: Number(candle.high),
        low: Number(candle.low),
        close: Number(candle.close),
      }))
      .filter(
        (candle) =>
          Number.isFinite(candle.time) &&
          Number.isFinite(candle.open) &&
          Number.isFinite(candle.high) &&
          Number.isFinite(candle.low) &&
          Number.isFinite(candle.close)
      );

    if (!formatted.length || requestId !== candlesRequestId) return;

    candleSeries.applyOptions({
      priceFormat: getPriceFormat(formatted[formatted.length - 1].close),
    });

    candleSeries.setData(formatted);

    if (fitContent) {
      chart.priceScale('right').applyOptions({ autoScale: true });
      chart.timeScale().fitContent();
    }
  } catch {
  }
}

document.getElementById('timeframe-buttons').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-bar]');
  if (!button) return;

  currentBar = button.dataset.bar;

  document
    .querySelectorAll('#timeframe-buttons button')
    .forEach((item) => item.classList.remove('active'));

  button.classList.add('active');
  loadCandles(true);
});

const ORDERS_LIMIT = 10;

let balancesCache = new Map();
let portfolioSummary = null;
let portfolioRequestId = 0;
let ordersOffset = 0;
let ordersTotal = 0;
let ordersPageItems = [];
let ordersRequestId = 0;
let orderSide = 'buy';
let orderSubmitting = false;
let toastTimer = null;

const balancesBody = document.getElementById('balances-body');
const balancesNote = document.getElementById('balances-note');
const statTotal = document.getElementById('stat-total');
const statTotalSub = document.getElementById('stat-total-sub');
const statUsdt = document.getElementById('stat-usdt');
const statAssets = document.getElementById('stat-assets');
const statAssetsSub = document.getElementById('stat-assets-sub');
const statUpnl = document.getElementById('stat-upnl');
const statUpnlSub = document.getElementById('stat-upnl-sub');

const orderSymbolSelect = document.getElementById('order-symbol');
const orderAmount = document.getElementById('order-amount');
const orderPrice = document.getElementById('order-price');
const orderQuantity = document.getElementById('order-quantity');
const orderAvailable = document.getElementById('order-available');
const orderError = document.getElementById('order-error');
const orderSubmit = document.getElementById('order-submit');
const sideTabButtons = document.querySelectorAll('.side-tab');
const quickAmountButtons = document.querySelectorAll('.quick-amounts button');

const ordersBody = document.getElementById('orders-body');
const ordersPrevBtn = document.getElementById('orders-prev-btn');
const ordersNextBtn = document.getElementById('orders-next-btn');
const ordersPaginationInfo = document.getElementById('orders-pagination-info');
const ordersPnlSummary = document.getElementById('orders-pnl-summary');

const toast = document.getElementById('toast');

async function authFetch(url, options = {}) {
  const token = getToken();

  if (!token) {
    applyAuthUI(false);
    return null;
  }

  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(url, { ...options, headers });

  if (response.status === 401) {
    handleSessionExpired();
    return null;
  }

  return response;
}

function formatMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return `$${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatSignedMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  const sign = num > 0 ? '+' : num < 0 ? '-' : '';
  return `${sign}$${Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatQty(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 8,
  });
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function nowTime() {
  return new Date().toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function showToast(message, type = 'success') {
  if (toastTimer) clearTimeout(toastTimer);
  toast.textContent = message;
  toast.className = `toast ${type}`;
  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 4500);
}

function getBaseCurrency() {
  return currentSymbol.split('-')[0] || currentSymbol;
}

function getUsdtAvailable() {
  const balance = balancesCache.get('USDT');
  return balance ? Number(balance.amount) || 0 : 0;
}

async function enrichBalances(balances) {
  return Promise.all(
    balances.map(async (balance) => {
      const currency = String(balance.currency || '').toUpperCase();
      const amount = Number(balance.amount) || 0;
      const avgEntry = Number(balance.avg_entry_price) || 0;
      let price = 1;

      if (currency !== 'USDT') {
        price = await getSymbolPrice(`${currency}-USDT`);
      }

      const value = price == null ? null : amount * price;
      const cost = avgEntry > 0 ? avgEntry * amount : null;
      const upnl =
        currency !== 'USDT' && price != null && avgEntry > 0
          ? (price - avgEntry) * amount
          : null;

      return {
        currency,
        amount,
        avgEntry,
        price,
        value,
        cost,
        upnl,
      };
    })
  );
}

function summarizeBalances(items) {
  let total = 0;
  let usdt = 0;
  let assets = 0;
  let upnl = 0;
  let costBasis = 0;
  let missing = 0;
  let positions = 0;

  items.forEach((item) => {
    if (item.currency === 'USDT') {
      usdt = item.amount;
      total += item.amount;
      return;
    }

    if (item.amount > 0) positions += 1;

    if (item.value == null) {
      missing += 1;
    } else {
      total += item.value;
      assets += item.value;
    }

    if (item.upnl != null) upnl += item.upnl;
    if (item.cost != null) costBasis += item.cost;
  });

  return {
    total,
    usdt,
    assets,
    upnl,
    missing,
    positions,
    upnlPct: costBasis > 0 ? (upnl / costBasis) * 100 : null,
  };
}

function renderPortfolio(items, summary) {
  const sorted = [...items].sort((a, b) => {
    if (a.currency === 'USDT') return -1;
    if (b.currency === 'USDT') return 1;

    const aValue = a.value == null ? -1 : a.value;
    const bValue = b.value == null ? -1 : b.value;

    if (aValue !== bValue) return bValue - aValue;
    return a.currency.localeCompare(b.currency);
  });

  balancesBody.innerHTML = sorted
    .map((item) => {
      const share =
        item.value != null && summary.total > 0
          ? (item.value / summary.total) * 100
          : null;

      const pnlClass =
        item.upnl == null ? 'muted' : item.upnl >= 0 ? 'text-up' : 'text-down';
      const pnlText = item.upnl == null ? '—' : formatSignedMoney(item.upnl);
      const shareText = share == null ? '—' : `${share.toFixed(2)}%`;
      const shareWidth =
        share == null ? 0 : Math.min(100, Math.max(0, share));

      return `
        <tr>
          <td>
            <div class="asset-code">${escapeHtml(item.currency)}</div>
            <div class="asset-quote">${
              item.currency === 'USDT' ? 'Свободные средства' : '/ USDT'
            }</div>
          </td>
          <td class="num">${formatQty(item.amount)}</td>
          <td class="num">${
            item.price != null ? `$${formatPrice(item.price)}` : '—'
          }</td>
          <td class="num">${
            item.value != null ? formatMoney(item.value) : '—'
          }</td>
          <td class="num">${
            item.currency !== 'USDT' && item.avgEntry > 0
              ? `$${formatPrice(item.avgEntry)}`
              : '—'
          }</td>
          <td class="num ${pnlClass}">${pnlText}</td>
          <td class="num share-cell">
            <span class="share-value">${shareText}</span>
            ${
              share != null
                ? `<span class="share-bar"><i style="width:${shareWidth.toFixed(
                    2
                  )}%"></i></span>`
                : ''
            }
          </td>
        </tr>
      `;
    })
    .join('');

  statTotal.textContent = `${summary.missing ? '≈ ' : ''}${formatMoney(
    summary.total
  )}`;
  statTotalSub.textContent = `Активов с балансом: ${summary.positions}`;
  statUsdt.textContent = formatMoney(summary.usdt);
  statAssets.textContent = formatMoney(summary.assets);
  statAssetsSub.textContent =
    summary.total > 0
      ? `${((summary.assets / summary.total) * 100).toFixed(2)}% портфеля`
      : '—';

  statUpnl.textContent = formatSignedMoney(summary.upnl);
  statUpnl.classList.remove('text-up', 'text-down');

  if (summary.upnl > 0) statUpnl.classList.add('text-up');
  if (summary.upnl < 0) statUpnl.classList.add('text-down');

  statUpnlSub.textContent =
    summary.upnlPct != null
      ? `${summary.upnlPct >= 0 ? '+' : ''}${summary.upnlPct.toFixed(
          2
        )}% к средней`
      : 'По средней цене входа';

  if (summary.missing > 0) {
    balancesNote.textContent = `Не удалось получить цену для ${summary.missing} актива(ов). Итоговая стоимость рассчитана без них.`;
    balancesNote.classList.remove('hidden');
  } else {
    balancesNote.classList.add('hidden');
  }

  portfolioUpdated.textContent = `Обновлено ${nowTime()}${
    summary.missing ? ' · цены неполные' : ''
  }`;
}

async function loadPortfolio(options = {}) {
  const silent = Boolean(options.silent);

  if (!getToken()) {
    applyAuthUI(false);
    return;
  }

  const requestId = ++portfolioRequestId;

  if (!silent) {
    balancesBody.innerHTML =
      '<tr><td colspan="7" class="table-empty">Загрузка балансов...</td></tr>';
    balancesNote.classList.add('hidden');
  }

  try {
    const response = await authFetch(`${API_BASE_URL}/trading/balances`);
    if (!response) return;

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(parseErrorDetail(data, response.status));
    }

    if (requestId !== portfolioRequestId) return;

    const balances = Array.isArray(data) ? data : [];
    balancesCache = new Map(
      balances.map((item) => [String(item.currency).toUpperCase(), item])
    );

    const enriched = await enrichBalances(balances);

    if (requestId !== portfolioRequestId) return;

    portfolioSummary = summarizeBalances(enriched);
    renderPortfolio(enriched, portfolioSummary);
  } catch (error) {
    if (requestId !== portfolioRequestId) return;

    if (!silent) {
      balancesBody.innerHTML = `<tr><td colspan="7" class="table-empty">${escapeHtml(
        error.message || 'Не удалось загрузить балансы'
      )}</td></tr>`;
      balancesNote.classList.add('hidden');
    } else {
      portfolioUpdated.textContent = 'Не удалось обновить портфель';
    }
  }
}

function syncOrderSymbols() {
  const symbols = [];
  const seen = new Set();

  const addSymbol = (symbol) => {
    const normalized = String(symbol || '').toUpperCase();
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    symbols.push(normalized);
  };

  addSymbol(currentSymbol);
  tickersCache.forEach((ticker) => addSymbol(ticker.symbol));

  balancesCache.forEach((_, currency) => {
    if (currency !== 'USDT') addSymbol(`${currency}-USDT`);
  });

  const signature = symbols.join('|');

  if (orderSymbolSelect.dataset.signature !== signature) {
    orderSymbolSelect.dataset.signature = signature;
    orderSymbolSelect.innerHTML = symbols
      .map(
        (symbol) =>
          `<option value="${escapeHtml(symbol)}">${escapeHtml(symbol)}</option>`
      )
      .join('');
  }

  if (seen.has(currentSymbol)) {
    orderSymbolSelect.value = currentSymbol;
  }
}

function updateOrderSubmitLabel() {
  const base = getBaseCurrency();
  orderSubmit.textContent = `${
    orderSide === 'buy' ? 'Купить' : 'Продать'
  } ${base}`;
}

function updateOrderEstimates() {
  const amount = Number(orderAmount.value);
  const price = currentSymbolPrice;
  const base = getBaseCurrency();

  orderQuantity.textContent =
    amount > 0 && price != null && price > 0
      ? `≈ ${formatQty(amount / price)} ${base}`
      : '—';

  let exceeds = false;

  if (orderSide === 'buy') {
    const available = getUsdtAvailable();
    orderAvailable.textContent = formatMoney(available);
    exceeds = amount > 0 && amount > available + 0.00000001;
  } else {
    const balance = balancesCache.get(base);
    const quantity = balance ? Number(balance.amount) || 0 : 0;
    const maxUsdt = price != null ? quantity * price : null;

    orderAvailable.textContent =
      maxUsdt != null
        ? `${formatQty(quantity)} ${base} (${formatMoney(maxUsdt)})`
        : `${formatQty(quantity)} ${base}`;

    exceeds =
      amount > 0 &&
      maxUsdt != null &&
      amount > maxUsdt + 0.00000001;
  }

  orderAvailable.classList.toggle('text-down', exceeds);
}

async function refreshOrderQuote(force = false) {
  const price = await getSymbolPrice(currentSymbol, force);
  currentSymbolPrice = price;
  orderPrice.textContent = price != null ? `$${formatPrice(price)}` : '—';
  updateOrderEstimates();
}

function setOrderSide(side) {
  orderSide = side === 'sell' ? 'sell' : 'buy';

  sideTabButtons.forEach((tab) => {
    const active = tab.dataset.side === orderSide;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });

  orderSubmit.classList.remove('btn-primary', 'btn-buy', 'btn-sell');
  orderSubmit.classList.add(orderSide === 'buy' ? 'btn-buy' : 'btn-sell');

  updateOrderSubmitLabel();
  updateOrderEstimates();
}

function applyOrderPercent(percent) {
  const price = currentSymbolPrice;
  if (price == null || price <= 0) return;

  let maxUsdt = 0;

  if (orderSide === 'buy') {
    maxUsdt = getUsdtAvailable();
  } else {
    const balance = balancesCache.get(getBaseCurrency());
    const quantity = balance ? Number(balance.amount) || 0 : 0;
    maxUsdt = quantity * price;
  }

  const value = Math.floor(((maxUsdt * percent) / 100) * 100) / 100;

  if (!Number.isFinite(value) || value <= 0) {
    orderAmount.value = '';
  } else {
    orderAmount.value = value.toFixed(2);
  }

  updateOrderEstimates();
}

function showOrderError(message) {
  orderError.textContent = message;
  orderError.classList.remove('hidden');
}

function hideOrderError() {
  orderError.textContent = '';
  orderError.classList.add('hidden');
}

sideTabButtons.forEach((tab) => {
  tab.addEventListener('click', () => setOrderSide(tab.dataset.side));
});

quickAmountButtons.forEach((button) => {
  button.addEventListener('click', () => {
    applyOrderPercent(Number(button.dataset.percent));
  });
});

orderAmount.addEventListener('input', updateOrderEstimates);

orderSymbolSelect.addEventListener('change', () => {
  selectSymbol(orderSymbolSelect.value);
});

orderForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  if (orderSubmitting) return;

  hideOrderError();

  const amount = Number(orderAmount.value);
  const symbol = currentSymbol;
  const side = orderSide;
  const base = getBaseCurrency();

  if (!Number.isFinite(amount) || amount <= 0) {
    showOrderError('Введите сумму больше 0');
    return;
  }

  if (amount < 1) {
    showOrderError('Минимальная сумма ордера — 1 USDT');
    return;
  }

  if (!symbol.includes('-')) {
    showOrderError('Некорректная торговая пара');
    return;
  }

  if (side === 'buy') {
    if (amount > getUsdtAvailable() + 0.00000001) {
      showOrderError('Недостаточно USDT для покупки');
      return;
    }
  } else {
    const balance = balancesCache.get(base);
    const quantity = balance ? Number(balance.amount) || 0 : 0;

    if (
      currentSymbolPrice != null &&
      amount > quantity * currentSymbolPrice + 0.00000001
    ) {
      showOrderError(`Недостаточно ${base} для продажи`);
      return;
    }
  }

  orderSubmitting = true;
  orderSubmit.disabled = true;
  orderSubmit.textContent = 'Отправка...';

  try {
    const response = await authFetch(`${API_BASE_URL}/trading/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symbol,
        side,
        amount_usdt: amount.toFixed(8),
      }),
    });

    if (!response) return;

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      showOrderError(parseErrorDetail(data, response.status));
      return;
    }

    orderAmount.value = '';
    hideOrderError();

    const quantity = data && data.quantity ? formatQty(data.quantity) : '';
    const price =
      data && data.price != null
        ? ` по $${formatPrice(data.price)}`
        : '';

    showToast(
      `${side === 'buy' ? 'Куплено' : 'Продано'} ${quantity} ${base}${price}`,
      'success'
    );

    ordersOffset = 0;

    await Promise.all([
      loadPortfolio({ silent: true }),
      loadOrders(),
    ]);

    syncOrderSymbols();
    updateOrderEstimates();
  } catch {
    showOrderError('Сетевая ошибка');
  } finally {
    orderSubmitting = false;
    orderSubmit.disabled = false;
    updateOrderSubmitLabel();
  }
});

function renderOrders(items) {
  if (!items.length) {
    ordersBody.innerHTML =
      '<tr><td colspan="9" class="table-empty">Ордеров пока нет</td></tr>';
    ordersPnlSummary.classList.add('hidden');
    return;
  }

  const statusLabels = {
    filled: 'Исполнен',
    open: 'Открыт',
    cancelled: 'Отменён',
  };

  ordersBody.innerHTML = items
    .map((order) => {
      const side = String(order.side || '').toLowerCase();
      const status = String(order.status || '').toLowerCase();
      const pnl = order.realized_pnl;
      const pnlNumber = pnl == null ? null : Number(pnl);
      const pnlClass =
        pnlNumber == null
          ? 'muted'
          : pnlNumber > 0
          ? 'text-up'
          : pnlNumber < 0
          ? 'text-down'
          : 'muted';
      const statusClass = ['filled', 'open', 'cancelled'].includes(status)
        ? `badge-${status}`
        : 'badge-cancelled';

      return `
        <tr>
          <td>${escapeHtml(formatDateTime(order.created_at))}</td>
          <td class="asset-code">${escapeHtml(order.symbol)}</td>
          <td>
            <span class="badge ${
              side === 'buy' ? 'badge-buy' : 'badge-sell'
            }">${side === 'buy' ? 'Покупка' : 'Продажа'}</span>
          </td>
          <td class="muted">${
            order.order_type === 'limit' ? 'Лимит' : 'Маркет'
          }</td>
          <td>
            <span class="badge ${statusClass}">${
              statusLabels[status] || escapeHtml(status)
            }</span>
          </td>
          <td class="num">${formatQty(order.quantity)}</td>
          <td class="num">$${formatPrice(order.price)}</td>
          <td class="num">${formatMoney(order.total_usdt)}</td>
          <td class="num ${pnlClass}">${
            pnlNumber == null ? '—' : formatSignedMoney(pnlNumber)
          }</td>
        </tr>
      `;
    })
    .join('');

  const hasPnl = items.some((order) => order.realized_pnl != null);

  if (!hasPnl) {
    ordersPnlSummary.classList.add('hidden');
    return;
  }

  const pagePnl = items.reduce((sum, order) => {
    if (order.realized_pnl == null) return sum;
    return sum + Number(order.realized_pnl);
  }, 0);

  ordersPnlSummary.textContent = `PnL страницы: ${formatSignedMoney(pagePnl)}`;
  ordersPnlSummary.classList.remove('hidden', 'text-up', 'text-down');

  if (pagePnl > 0) ordersPnlSummary.classList.add('text-up');
  if (pagePnl < 0) ordersPnlSummary.classList.add('text-down');
}

function updateOrdersPagination() {
  if (ordersTotal === 0) {
    ordersPaginationInfo.textContent = '0 из 0';
    ordersPrevBtn.disabled = true;
    ordersNextBtn.disabled = true;
    return;
  }

  const from = ordersOffset + 1;
  const to = Math.min(ordersOffset + ordersPageItems.length, ordersTotal);

  ordersPaginationInfo.textContent = `${from}–${to} из ${ordersTotal}`;
  ordersPrevBtn.disabled = ordersOffset === 0;
  ordersNextBtn.disabled = ordersOffset + ORDERS_LIMIT >= ordersTotal;
}

async function loadOrders(options = {}) {
  const silent = Boolean(options.silent);

  if (!getToken()) return;

  const requestId = ++ordersRequestId;

  if (!silent) {
    ordersBody.innerHTML =
      '<tr><td colspan="9" class="table-empty">Загрузка ордеров...</td></tr>';
    ordersPnlSummary.classList.add('hidden');
  }

  try {
    const response = await authFetch(
      `${API_BASE_URL}/trading/orders?limit=${ORDERS_LIMIT}&offset=${ordersOffset}`
    );

    if (!response) return;

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(parseErrorDetail(data, response.status));
    }

    if (requestId !== ordersRequestId) return;

    ordersTotal = Number(data.total) || 0;
    const items = Array.isArray(data.items) ? data.items : [];

    if (!items.length && ordersTotal > 0 && ordersOffset > 0) {
      ordersOffset = Math.max(
        0,
        Math.floor((ordersTotal - 1) / ORDERS_LIMIT) * ORDERS_LIMIT
      );
      return loadOrders({ silent });
    }

    ordersPageItems = items;
    renderOrders(items);
    updateOrdersPagination();
    ordersUpdated.textContent = `Обновлено ${nowTime()}`;
  } catch (error) {
    if (requestId !== ordersRequestId) return;

    if (!silent) {
      ordersBody.innerHTML = `<tr><td colspan="9" class="table-empty">${escapeHtml(
        error.message || 'Не удалось загрузить ордера'
      )}</td></tr>`;
      ordersUpdated.textContent = 'Ошибка загрузки';
    } else {
      ordersUpdated.textContent = 'Не удалось обновить';
    }

    ordersPnlSummary.classList.add('hidden');
  }
}

ordersPrevBtn.addEventListener('click', () => {
  if (ordersOffset === 0) return;
  ordersOffset = Math.max(0, ordersOffset - ORDERS_LIMIT);
  loadOrders();
});

ordersNextBtn.addEventListener('click', () => {
  if (ordersOffset + ORDERS_LIMIT >= ordersTotal) return;
  ordersOffset += ORDERS_LIMIT;
  loadOrders();
});

refreshPortfolioBtn.addEventListener('click', () => {
  loadPortfolio();
});

refreshOrdersBtn.addEventListener('click', () => {
  loadOrders();
});

function resetTradingState() {
  portfolioRequestId += 1;
  ordersRequestId += 1;

  balancesCache = new Map();
  portfolioSummary = null;
  ordersOffset = 0;
  ordersTotal = 0;
  ordersPageItems = [];

  balancesBody.innerHTML = '';
  ordersBody.innerHTML = '';

  balancesNote.classList.add('hidden');
  ordersPnlSummary.classList.add('hidden');
  ordersPnlSummary.textContent = '';

  statTotal.textContent = '—';
  statTotalSub.textContent = '—';
  statUsdt.textContent = '—';
  statAssets.textContent = '—';
  statAssetsSub.textContent = '—';
  statUpnl.textContent = '—';
  statUpnlSub.textContent = 'По средней цене входа';
  statUpnl.classList.remove('text-up', 'text-down');

  orderAmount.value = '';
  hideOrderError();
  orderAvailable.classList.remove('text-down');
  orderSymbolSelect.dataset.signature = '';

  syncOrderSymbols();
  updateOrderEstimates();

  ordersPaginationInfo.textContent = '—';
  ordersPrevBtn.disabled = true;
  ordersNextBtn.disabled = true;
}

symbolChangeHandler = () => {
  syncOrderSymbols();
  refreshOrderQuote();
};

tickersUpdatedHandler = () => {
  syncOrderSymbols();
  refreshOrderQuote();
};

tradingResetHandler = resetTradingState;

tradingRefreshHandler = async () => {
  syncOrderSymbols();
  await Promise.all([loadPortfolio(), loadOrders()]);
  await refreshOrderQuote();
};

async function init() {
  syncOrderSymbols();
  setOrderSide('buy');

  const marketPromise = Promise.all([loadTickers(), loadCandles(true)]);
  const loggedIn = await checkAuthStatus();

  await marketPromise;
  await refreshOrderQuote();

  if (loggedIn && getToken()) {
    await Promise.all([loadPortfolio(), loadOrders()]);
  }

  setInterval(async () => {
    await Promise.allSettled([loadTickers(), loadCandles(false)]);
    await refreshOrderQuote(false);

    if (getToken()) {
      await Promise.allSettled([
        loadPortfolio({ silent: true }),
        loadOrders({ silent: true }),
      ]);
    }
  }, 15000);
}

init();