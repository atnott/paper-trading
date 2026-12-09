const API_BASE_URL = '/api/v1';
const TICKERS_LIMIT = 10;

let currentSymbol = 'BTC-USDT';
let currentBar = '1H';
let authMode = 'login';
let tickersCache = [];
let currentOffset = 0;
let totalTickers = 0;

const guestControls = document.getElementById('guest-controls');
const userControls = document.getElementById('user-controls');
const headerUserEmail = document.getElementById('header-user-email');
const authModal = document.getElementById('auth-modal');
const modalTitle = document.getElementById('modal-title');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const authForm = document.getElementById('auth-form');
const errorBox = document.getElementById('error-box');

const prevPageBtn = document.getElementById('prev-page-btn');
const nextPageBtn = document.getElementById('next-page-btn');
const paginationInfo = document.getElementById('pagination-info');

const chartContainer = document.getElementById('chart-container');
let chart = null;
let candleSeries = null;

if (window.LightweightCharts) {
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

function openAuthModal(mode) {
  authMode = mode;
  showError(null);
  authForm.reset();
  if (mode === 'login') {
    modalTitle.textContent = 'Вход в аккаунт';
    authSubmitBtn.textContent = 'Sign In';
  } else {
    modalTitle.textContent = 'Регистрация';
    authSubmitBtn.textContent = 'Sign Up';
  }
  authModal.classList.remove('hidden');
}

function closeAuthModal() {
  authModal.classList.add('hidden');
  showError(null);
}

document.getElementById('open-login-btn').addEventListener('click', () => openAuthModal('login'));
document.getElementById('open-register-btn').addEventListener('click', () => openAuthModal('register'));
document.getElementById('close-modal-btn').addEventListener('click', closeAuthModal);

authModal.addEventListener('click', (e) => {
  if (e.target === authModal) closeAuthModal();
});

async function checkAuthStatus() {
  const token = localStorage.getItem('access_token');
  if (!token) {
    userControls.classList.add('hidden');
    guestControls.classList.remove('hidden');
    return;
  }

  try {
    const response = await fetch(`${API_BASE_URL}/users/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      localStorage.removeItem('access_token');
      userControls.classList.add('hidden');
      guestControls.classList.remove('hidden');
      return;
    }

    const user = await response.json();
    headerUserEmail.textContent = user.email;
    guestControls.classList.add('hidden');
    userControls.classList.remove('hidden');
  } catch {
  }
}

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  showError(null);

  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;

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
    closeAuthModal();
    await checkAuthStatus();
  } catch {
    showError('Сетевая ошибка');
  }
});

document.getElementById('logout-btn').addEventListener('click', () => {
  localStorage.removeItem('access_token');
  checkAuthStatus();
});

function formatPrice(val) {
  const num = Number(val);
  if (num >= 100) return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (num >= 1) return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return num.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}

async function updateActiveHeader() {
  document.getElementById('active-symbol').textContent = currentSymbol;
  const priceEl = document.getElementById('active-price');
  const changeEl = document.getElementById('active-change');

  const ticker = tickersCache.find((t) => t.symbol === currentSymbol);
  if (ticker) {
    priceEl.textContent = `$${formatPrice(ticker.last_price)}`;
    const change = Number(ticker.price_change_24h);
    const sign = change >= 0 ? '+' : '';
    changeEl.textContent = `${sign}${change.toFixed(2)}%`;
    changeEl.className = `change-tag ${change >= 0 ? 'positive' : 'negative'}`;
    return;
  }

  try {
    const resp = await fetch(`${API_BASE_URL}/market/price?symbol=${encodeURIComponent(currentSymbol)}`);
    if (!resp.ok) return;
    const price = await resp.json();
    priceEl.textContent = `$${formatPrice(price)}`;
    changeEl.textContent = '';
    changeEl.className = 'change-tag';
  } catch {
  }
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

  tickers.forEach((ticker) => {
    const change = Number(ticker.price_change_24h);
    const sign = change >= 0 ? '+' : '';
    const colorClass = change >= 0 ? 'positive' : 'negative';

    const item = document.createElement('div');
    item.className = `ticker-item ${ticker.symbol === currentSymbol ? 'active' : ''}`;
    item.innerHTML = `
      <div>
        <div class="ticker-name">${ticker.base_currency} <span style="color:#64748b;font-weight:400">/ USDT</span></div>
        <div class="ticker-sub">Vol $${(Number(ticker.volume_24h_usdt) / 1e6).toFixed(1)}M</div>
      </div>
      <div class="ticker-right">
        <div class="ticker-price">$${formatPrice(ticker.last_price)}</div>
        <div class="ticker-change ${colorClass}" style="background:none;padding:0">${sign}${change.toFixed(2)}%</div>
      </div>
    `;

    item.addEventListener('click', () => {
      if (currentSymbol === ticker.symbol) return;
      currentSymbol = ticker.symbol;
      updateActiveHeader();
      renderTickers(tickersCache);
      loadCandles(true);
    });

    listEl.appendChild(item);
  });
}

async function loadTickers() {
  try {
    const response = await fetch(
      `${API_BASE_URL}/market/tickers?limit=${TICKERS_LIMIT}&offset=${currentOffset}`
    );
    if (!response.ok) return;

    const page = await response.json();
    tickersCache = page.items;
    totalTickers = page.total;

    updateActiveHeader();
    renderTickers(tickersCache);
    updatePaginationControls();
  } catch {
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

let candlesRequestId = 0;

function getPriceFormat(price) {
  if (price >= 100) return { type: 'price', precision: 2, minMove: 0.01 };
  if (price >= 1) return { type: 'price', precision: 4, minMove: 0.0001 };
  return { type: 'price', precision: 6, minMove: 0.000001 };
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
    if (!raw.length || requestId !== candlesRequestId) return;

    const formatted = raw.map((c) => ({
      time: Number(c.time),
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
    }));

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
  const btn = event.target.closest('button[data-bar]');
  if (!btn) return;

  currentBar = btn.dataset.bar;
  document.querySelectorAll('#timeframe-buttons button').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  loadCandles(true);
  });
  checkAuthStatus();
  loadTickers();
  loadCandles(true);
  setInterval(() => {
      loadTickers();
      loadCandles(false);
    }, 15000
  );
