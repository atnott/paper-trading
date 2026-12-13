/* ═══════════════════════════════════════════════
   Paper Trading · терминал + аккаунт
   Роутинг: #/trade · #/account (без перезагрузки)
   ═══════════════════════════════════════════════ */
   const API_BASE_URL = '/api/v1';
   const TICKERS_LIMIT = 10;
   const ORDERS_LIMIT = 10;
   const PRICE_CACHE_TTL_MS = 30000;
   const REFRESH_INTERVAL_MS = 15000;
   const EPS = 0.00000001;
   
   /* ── Состояние ── */
   let currentSymbol = 'BTC-USDT';
   let currentBar = '1H';
   let currentScreen = 'trade';
   let authMode = 'login';
   let pendingRoute = null;
   let currentUser = null;
   let sessionExpiredNotified = false;
   
   let tickersCache = [];
   let currentOffset = 0;
   let totalTickers = 0;
   let tickersLoading = false;
   let currentSymbolPrice = null;
   let priceCache = new Map();
   let prevActivePrice = null;
   let priceFlashTimer = null;
   
   let candlesRequestId = 0;
   let portfolioRequestId = 0;
   let ordersRequestId = 0;
   
   let balancesCache = new Map();
   let portfolioSummary = null;
   let ordersOffset = 0;
   let ordersTotal = 0;
   let ordersItems = [];
   let bottomTab = 'assets';
   
   let orderSide = 'buy';
   let orderSubmitting = false;
   let toastTimer = null;
   let lastModalFocus = null;
   
   let chart = null;
   let candleSeries = null;
   let lastCandles = [];
   let needsChartFit = false;
   
   /* ── DOM ── */
   const $ = (id) => document.getElementById(id);
   const $$ = (sel) => Array.from(document.querySelectorAll(sel));
   
   const guestControls = $('guest-controls');
   const userControls = $('user-controls');
   const navTabs = $('nav-tabs');
   const headerUserEmail = $('header-user-email');
   const badgeUsdt = $('badge-usdt');
   const badgeTotal = $('badge-total');
   const accountBtn = $('account-btn');
   
   const screenTrade = $('screen-trade');
   const screenAccount = $('screen-account');
   
   const authModal = $('auth-modal');
   const modalTitle = $('modal-title');
   const authForm = $('auth-form');
   const authSubmitBtn = $('auth-submit-btn');
   const authSwitchLink = $('auth-switch-link');
   const authPassword = $('password');
   const errorBox = $('error-box');
   const toast = $('toast');
   
   const activeSymbol = $('active-symbol');
   const activePrice = $('active-price');
   const activeChange = $('active-change');
   const activeVolume = $('active-volume');
   const ohlcLegend = $('ohlc-legend');
   const legendO = $('legend-o');
   const legendH = $('legend-h');
   const legendL = $('legend-l');
   const legendC = $('legend-c');
   const legendChg = $('legend-chg');
   const chartContainer = $('chart-container');
   
   const prevPageBtn = $('prev-page-btn');
   const nextPageBtn = $('next-page-btn');
   const paginationInfo = $('pagination-info');
   
   const orderGate = $('order-login-gate');
   const orderForm = $('order-form');
   const orderSymbolSelect = $('order-symbol');
   const orderAmount = $('order-amount');
   const orderPercent = $('order-percent');
   const orderPrice = $('order-price');
   const orderQuantity = $('order-quantity');
   const orderAvailable = $('order-available');
   const orderError = $('order-error');
   const orderSubmit = $('order-submit');
   const sideTabButtons = $$('.side-tab');
   const quickAmountButtons = $$('.quick-amounts button');
   
   const bottomTabs = $('bottom-tabs');
   const bottomGuest = $('bottom-guest');
   const bottomContent = $('bottom-content');
   const tabBtnAssets = $('tab-btn-assets');
   const tabBtnOrders = $('tab-btn-orders');
   const tabAssetsCount = $('tab-assets-count');
   const tabOrdersCount = $('tab-orders-count');
   const paneAssets = $('pane-assets');
   const paneOrders = $('pane-orders');
   const ordersPnlSummary = $('orders-pnl-summary');
   const bottomUpdated = $('bottom-updated');
   const bottomRefreshBtn = $('bottom-refresh-btn');
   
   const ordersPrevBtn = $('orders-prev-btn');
   const ordersNextBtn = $('orders-next-btn');
   const ordersPaginationInfo = $('orders-pagination-info');
   
   const accountUpdated = $('account-updated');
   const accountRefreshBtn = $('account-refresh-btn');
   const profileAvatar = $('profile-avatar');
   const profileEmail = $('profile-email');
   const profileRole = $('profile-role');
   const profileJoined = $('profile-joined');
   const statTotal = $('stat-total');
   const statTotalSub = $('stat-total-sub');
   const statUsdt = $('stat-usdt');
   const statAssets = $('stat-assets');
   const statAssetsSub = $('stat-assets-sub');
   const statUpnl = $('stat-upnl');
   const statUpnlSub = $('stat-upnl-sub');
   const allocationBar = $('allocation-bar');
   const allocationLegend = $('allocation-legend');
   const allocationNote = $('allocation-note');
   const accountAssetsCount = $('account-assets-count');
   const accountOrdersTotal = $('account-orders-total');
   const accountOrdersPnl = $('account-orders-pnl');
   const accountOrdersPrevBtn = $('account-orders-prev-btn');
   const accountOrdersNextBtn = $('account-orders-next-btn');
   const accountOrdersPaginationInfo = $('account-orders-pagination-info');
   
   /* ═══════════ Утилиты ═══════════ */
   function getToken() {
     return localStorage.getItem('access_token');
   }
   
   function escapeHtml(value) {
     return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
       '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
     }[ch]));
   }
   
   function parseErrorDetail(data, status) {
     if (status === 429) return 'Слишком много попыток! Подождите минуту.';
     if (!data || !data.detail) return `Ошибка сервера (код ${status})`;
     if (Array.isArray(data.detail)) {
       return data.detail
         .map((err) => `${err.loc && err.loc.length ? err.loc[err.loc.length - 1] : 'поле'}: ${err.msg}`)
         .join('; ');
     }
     return data.detail;
   }
   
   function formatPrice(value) {
     const num = Number(value);
     if (!Number.isFinite(num)) return '—';
     const digits = num >= 100 ? [2, 2] : num >= 1 ? [2, 4] : num >= 0.01 ? [4, 6] : [6, 8];
     return num.toLocaleString('en-US', { minimumFractionDigits: digits[0], maximumFractionDigits: digits[1] });
   }
   
   function formatMoney(value) {
     const num = Number(value);
     if (!Number.isFinite(num)) return '—';
     return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
   }
   
   function formatSignedMoney(value) {
     const num = Number(value);
     if (!Number.isFinite(num)) return '—';
     const sign = num > 0 ? '+' : num < 0 ? '-' : '';
     return `${sign}$${Math.abs(num).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
   }
   
   function formatQty(value) {
     const num = Number(value);
     if (!Number.isFinite(num)) return '—';
     return num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 8 });
   }
   
   function formatVolume(value) {
     const num = Number(value);
     if (!Number.isFinite(num)) return '—';
     if (num >= 1e9) return `$${(num / 1e9).toFixed(2)}B`;
     if (num >= 1e6) return `$${(num / 1e6).toFixed(1)}M`;
     if (num >= 1e3) return `$${(num / 1e3).toFixed(0)}K`;
     return `$${num.toFixed(0)}`;
   }
   
   function formatDateTime(value) {
     const date = new Date(value);
     if (Number.isNaN(date.getTime())) return '—';
     return date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
   }
   
   function formatDate(value) {
     const date = new Date(value);
     if (Number.isNaN(date.getTime())) return '—';
     return date.toLocaleDateString('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' });
   }
   
   function nowTime() {
     return new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
   }
   
   function showToast(message, type = 'success') {
     if (toastTimer) clearTimeout(toastTimer);
     toast.innerHTML = `<span class="toast-icon">${type === 'error' ? '!' : '✓'}</span><span>${escapeHtml(message)}</span>`;
     toast.className = `toast ${type}`;
     toastTimer = setTimeout(() => toast.classList.add('hidden'), 4500);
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
   
   function showOrderError(message) {
     orderError.textContent = message;
     orderError.classList.remove('hidden');
   }
   
   function hideOrderError() {
     orderError.textContent = '';
     orderError.classList.add('hidden');
   }
   
   function setUpdated(text) {
     const value = text || `Обновлено ${nowTime()}`;
     bottomUpdated.textContent = value;
     accountUpdated.textContent = value;
   }
   
   /* ═══════════ Роутинг ═══════════ */
   function routeFromHash() {
     return location.hash.startsWith('#/account') ? 'account' : 'trade';
   }
   
   function renderRoute(route) {
     if (route === 'account' && !getToken()) {
       pendingRoute = 'account';
       location.hash = '#/trade';
       openAuthModal('login');
       showError('Войдите, чтобы открыть личный кабинет');
       return;
     }
     currentScreen = route;
     screenTrade.classList.toggle('hidden', route !== 'trade');
     screenAccount.classList.toggle('hidden', route !== 'account');
     $$('.nav-tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.route === route));
     accountBtn.classList.toggle('is-active', route === 'account');
     document.title = route === 'account' ? 'Paper Trading — Аккаунт' : 'Paper Trading — Терминал';
     if (route === 'account') {
       window.scrollTo({ top: 0 });
     } else if (needsChartFit && chart) {
       needsChartFit = false;
       requestAnimationFrame(() => {
         try { chart.timeScale().fitContent(); } catch { /* noop */ }
       });
     }
   }
   
   window.addEventListener('hashchange', () => renderRoute(routeFromHash()));
   
   /* ═══════════ Авторизация ═══════════ */
   function openAuthModal(mode) {
     authMode = mode;
     showError(null);
     authForm.reset();
     if (mode === 'login') {
       modalTitle.textContent = 'Вход в аккаунт';
       authSubmitBtn.textContent = 'Войти';
       authPassword.autocomplete = 'current-password';
       authSwitchLink.textContent = 'Нет аккаунта? Зарегистрироваться';
     } else {
       modalTitle.textContent = 'Регистрация';
       authSubmitBtn.textContent = 'Создать аккаунт';
       authPassword.autocomplete = 'new-password';
       authSwitchLink.textContent = 'Уже есть аккаунт? Войти';
     }
     lastModalFocus = document.activeElement;
     authModal.classList.remove('hidden');
     requestAnimationFrame(() => $('email').focus());
   }
   
   function closeAuthModal() {
     authModal.classList.add('hidden');
     showError(null);
     pendingRoute = null;
     if (lastModalFocus && typeof lastModalFocus.focus === 'function') lastModalFocus.focus();
   }
   
   function renderProfile() {
     if (!currentUser) {
       profileAvatar.textContent = '—';
       profileEmail.textContent = '—';
       profileRole.textContent = 'Трейдер';
       profileRole.classList.remove('admin');
       profileJoined.textContent = '—';
       return;
     }
     const email = currentUser.email || '';
     profileAvatar.textContent = email ? email[0].toUpperCase() : '·';
     profileEmail.textContent = email || '—';
     const isAdmin = currentUser.role === 'admin';
     profileRole.textContent = isAdmin ? 'Администратор' : 'Трейдер';
     profileRole.classList.toggle('admin', isAdmin);
     profileJoined.textContent = currentUser.created_at ? `С нами с ${formatDate(currentUser.created_at)}` : '—';
   }
   
   function applyAuthUI(loggedIn) {
     guestControls.classList.toggle('hidden', loggedIn);
     userControls.classList.toggle('hidden', !loggedIn);
     navTabs.classList.toggle('hidden', !loggedIn);
     orderGate.classList.toggle('hidden', loggedIn);
     orderForm.classList.toggle('hidden', !loggedIn);
     bottomGuest.classList.toggle('hidden', loggedIn);
     bottomTabs.classList.toggle('hidden', !loggedIn);
     bottomContent.classList.toggle('hidden', !loggedIn);
     if (loggedIn) {
       renderProfile();
     } else {
       currentUser = null;
       headerUserEmail.textContent = '';
       renderProfile();
       updateBadge(null);
       resetTradingState();
       if (currentScreen === 'account') location.hash = '#/trade';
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
       currentUser = await response.json();
       headerUserEmail.textContent = currentUser.email || '';
       renderProfile();
       return true;
     } catch {
       return true;
     }
   }
   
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
   
   authForm.addEventListener('submit', async (event) => {
     event.preventDefault();
     showError(null);
     const email = $('email').value.trim();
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
       const target = pendingRoute;
       closeAuthModal();
       await checkAuthStatus();
       syncOrderSymbols();
       await Promise.allSettled([loadPortfolio(), loadOrders()]);
       await refreshOrderQuote();
       updateOrderEstimates();
       if (target === 'account' && getToken()) location.hash = '#/account';
     } catch {
       showError('Сетевая ошибка');
     } finally {
       authSubmitBtn.disabled = false;
     }
   });
   
   $('logout-btn').addEventListener('click', () => {
     localStorage.removeItem('access_token');
     sessionExpiredNotified = false;
     applyAuthUI(false);
     showToast('Вы вышли из аккаунта');
   });
   
   $('open-login-btn').addEventListener('click', () => openAuthModal('login'));
   $('open-register-btn').addEventListener('click', () => openAuthModal('register'));
   $('order-login-btn').addEventListener('click', () => openAuthModal('login'));
   $('order-register-btn').addEventListener('click', () => openAuthModal('register'));
   $('bottom-login-btn').addEventListener('click', () => openAuthModal('login'));
   $('bottom-register-btn').addEventListener('click', () => openAuthModal('register'));
   $('close-modal-btn').addEventListener('click', closeAuthModal);
   authSwitchLink.addEventListener('click', () => openAuthModal(authMode === 'login' ? 'register' : 'login'));
   authModal.addEventListener('click', (event) => {
     if (event.target === authModal) closeAuthModal();
   });
   document.addEventListener('keydown', (event) => {
     if (event.key === 'Escape' && !authModal.classList.contains('hidden')) closeAuthModal();
   });
   
   /* ═══════════ График ═══════════ */
   if (window.LightweightCharts && chartContainer) {
     chart = LightweightCharts.createChart(chartContainer, {
       autoSize: true,
       layout: {
         background: { type: 'solid', color: '#141514' },
         textColor: '#9ca3af',
         fontSize: 11,
         fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
       },
       grid: {
         vertLines: { color: '#1f211f' },
         horzLines: { color: '#1f211f' },
       },
       crosshair: {
         mode: LightweightCharts.CrosshairMode.Normal,
         vertLine: { color: '#6b7280', width: 1, style: LightweightCharts.LineStyle.LargeDashed, labelBackgroundColor: '#363a36' },
         horzLine: { color: '#6b7280', width: 1, style: LightweightCharts.LineStyle.LargeDashed, labelBackgroundColor: '#363a36' },
       },
       rightPriceScale: { borderColor: '#262826' },
       timeScale: { borderColor: '#262826', timeVisible: true, secondsVisible: false, rightOffset: 4, barSpacing: 8 },
       localization: { locale: 'ru-RU' },
     });
     candleSeries = chart.addCandlestickSeries({
       upColor: '#22c55e',
       downColor: '#ef4444',
       borderVisible: false,
       wickUpColor: '#4ade80',
       wickDownColor: '#ef4444',
       priceLineColor: '#4ade80',
       priceLineStyle: LightweightCharts.LineStyle.Dashed,
       priceLineWidth: 1,
     });
     chart.subscribeCrosshairMove((param) => {
       if (!param || param.time === undefined || !param.seriesData || !candleSeries) {
         renderLegend(lastCandles[lastCandles.length - 1]);
         return;
       }
       const data = param.seriesData.get(candleSeries);
       renderLegend(data && data.open !== undefined ? data : lastCandles[lastCandles.length - 1]);
     });
   } else if (chartContainer) {
     chartContainer.innerHTML = '<div class="chart-fallback">Библиотека графика не загрузилась. Обновите страницу.</div>';
   }
   
   function renderLegend(candle) {
     if (!candle) {
       legendO.textContent = legendH.textContent = legendL.textContent = legendC.textContent = '—';
       legendChg.textContent = '';
       legendChg.className = 'legend-chg';
       ohlcLegend.removeAttribute('data-dir');
       return;
     }
     const up = candle.close >= candle.open;
     legendO.textContent = formatPrice(candle.open);
     legendH.textContent = formatPrice(candle.high);
     legendL.textContent = formatPrice(candle.low);
     legendC.textContent = formatPrice(candle.close);
     const chg = candle.open > 0 ? ((candle.close - candle.open) / candle.open) * 100 : 0;
     legendChg.textContent = `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%`;
     legendChg.className = `legend-chg ${up ? 'text-up' : 'text-down'}`;
     ohlcLegend.dataset.dir = up ? 'up' : 'down';
   }
   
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
     const barToLoad = currentBar;
     if (fitContent) {
       candleSeries.setData([]);
       renderLegend(null);
     }
     try {
       const response = await fetch(
         `${API_BASE_URL}/market/candles?symbol=${encodeURIComponent(symbolToLoad)}&bar=${barToLoad}&limit=120`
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
         .filter((candle) =>
           Number.isFinite(candle.time) && Number.isFinite(candle.open) &&
           Number.isFinite(candle.high) && Number.isFinite(candle.low) && Number.isFinite(candle.close)
         );
       if (!formatted.length || requestId !== candlesRequestId) return;
       lastCandles = formatted;
       const last = formatted[formatted.length - 1];
       candleSeries.applyOptions({
         priceFormat: getPriceFormat(last.close),
         priceLineColor: last.close >= last.open ? '#4ade80' : '#ef4444',
       });
       candleSeries.setData(formatted);
       renderLegend(last);
       if (fitContent) {
         chart.priceScale('right').applyOptions({ autoScale: true });
         if (currentScreen === 'trade') {
           chart.timeScale().fitContent();
         } else {
           needsChartFit = true;
         }
       }
     } catch { /* оставляем предыдущие данные */ }
   }
   
   $('timeframe-buttons').addEventListener('click', (event) => {
     const button = event.target.closest('button[data-bar]');
     if (!button || button.dataset.bar === currentBar) return;
     currentBar = button.dataset.bar;
     $$('#timeframe-buttons button').forEach((item) => item.classList.remove('active'));
     button.classList.add('active');
     loadCandles(true);
   });
   
   /* ═══════════ Рынки ═══════════ */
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
     if (!force && cached && Date.now() - cached.ts < PRICE_CACHE_TTL_MS) return cached.price;
     const ticker = tickersCache.find((item) => item.symbol === symbol);
     if (ticker) {
       const price = Number(ticker.last_price);
       if (Number.isFinite(price) && price > 0) {
         priceCache.set(symbol, { price, ts: Date.now() });
         return price;
       }
     }
     try {
       const response = await fetch(`${API_BASE_URL}/market/price?symbol=${encodeURIComponent(symbol)}`);
       if (!response.ok) return cached ? cached.price : null;
       const price = Number(await response.json());
       if (!Number.isFinite(price) || price <= 0) return cached ? cached.price : null;
       priceCache.set(symbol, { price, ts: Date.now() });
       return price;
     } catch {
       return cached ? cached.price : null;
     }
   }
   
   function setActivePrice(price) {
     if (price == null) {
       activePrice.textContent = '—';
       prevActivePrice = null;
       return;
     }
     activePrice.textContent = `$${formatPrice(price)}`;
     if (prevActivePrice != null && price !== prevActivePrice) {
       const cls = price > prevActivePrice ? 'flash-up' : 'flash-down';
       activePrice.classList.remove('flash-up', 'flash-down');
       void activePrice.offsetWidth;
       activePrice.classList.add(cls);
       if (priceFlashTimer) clearTimeout(priceFlashTimer);
       priceFlashTimer = setTimeout(() => activePrice.classList.remove('flash-up', 'flash-down'), 750);
     }
     prevActivePrice = price;
   }
   
   async function updateActiveHeader() {
     const symbol = currentSymbol;
     activeSymbol.textContent = symbol;
     const ticker = tickersCache.find((item) => item.symbol === symbol);
     if (ticker) {
       const price = Number(ticker.last_price);
       const change = Number(ticker.price_change_24h);
       currentSymbolPrice = price;
       setActivePrice(price);
       activeChange.textContent = `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`;
       activeChange.className = `change-tag mono ${change >= 0 ? 'positive' : 'negative'}`;
       activeVolume.textContent = formatVolume(ticker.volume_24h_usdt);
       updateOrderEstimates();
       return;
     }
     activeChange.textContent = '—';
     activeChange.className = 'change-tag mono';
     activeVolume.textContent = '—';
     const price = await getSymbolPrice(symbol);
     if (symbol !== currentSymbol) return;
     currentSymbolPrice = price;
     setActivePrice(price);
     updateOrderEstimates();
   }
   
   function renderTickers() {
     const listEl = $('tickers-list');
     if (!tickersCache.length) {
       listEl.innerHTML = '<div class="loading">Нет доступных котировок</div>';
       return;
     }
     listEl.innerHTML = tickersCache.map((ticker) => {
       const change = Number(ticker.price_change_24h);
       const colorClass = change >= 0 ? 'text-up' : 'text-down';
       const sign = change >= 0 ? '+' : '';
       return `
         <div class="ticker-item ${ticker.symbol === currentSymbol ? 'active' : ''}" data-symbol="${escapeHtml(ticker.symbol)}" role="button" tabindex="0">
           <div>
             <div class="ticker-name">${escapeHtml(ticker.base_currency)}<span class="ticker-quote"> / USDT</span></div>
             <div class="ticker-sub">Vol ${formatVolume(ticker.volume_24h_usdt)}</div>
           </div>
           <div class="ticker-right">
             <div class="ticker-price">$${formatPrice(ticker.last_price)}</div>
             <div class="ticker-change ${colorClass}">${sign}${change.toFixed(2)}%</div>
           </div>
         </div>`;
     }).join('');
   }
   
   $('tickers-list').addEventListener('click', (event) => {
     const item = event.target.closest('.ticker-item[data-symbol]');
     if (item) selectSymbol(item.dataset.symbol);
   });
   $('tickers-list').addEventListener('keydown', (event) => {
     if (event.key !== 'Enter' && event.key !== ' ') return;
     const item = event.target.closest('.ticker-item[data-symbol]');
     if (item) {
       event.preventDefault();
       selectSymbol(item.dataset.symbol);
     }
   });
   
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
   
   async function loadTickers() {
     if (tickersLoading) return;
     tickersLoading = true;
     try {
       const response = await fetch(`${API_BASE_URL}/market/tickers?limit=${TICKERS_LIMIT}&offset=${currentOffset}`);
       if (!response.ok) return;
       const page = await response.json();
       tickersCache = Array.isArray(page.items) ? page.items : [];
       totalTickers = Number(page.total) || 0;
       cacheTickerPrices();
       updateActiveHeader();
       renderTickers();
       updatePaginationControls();
       syncOrderSymbols();
       updateOrderEstimates();
     } catch { /* оставляем предыдущие данные */ } finally {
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
   
   function selectSymbol(symbol) {
     const next = String(symbol).trim().toUpperCase();
     if (!next || next === currentSymbol) return;
     currentSymbol = next;
     currentSymbolPrice = null;
     prevActivePrice = null;
     updateActiveHeader();
     renderTickers();
     loadCandles(true);
     syncOrderSymbols();
     refreshOrderQuote();
   }
   
   async function refreshOrderQuote(force = false) {
     const symbol = currentSymbol;
     const price = await getSymbolPrice(symbol, force);
     if (symbol !== currentSymbol) return;
     currentSymbolPrice = price;
     updateOrderEstimates();
   }
   
   /* ═══════════ Портфель ═══════════ */
   function updateBadge(summary) {
     if (!summary) {
       badgeUsdt.textContent = '—';
       badgeTotal.textContent = 'Портфель —';
       return;
     }
     badgeUsdt.textContent = `${Number(summary.usdt).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`;
     badgeTotal.textContent = `Портфель ${summary.missing ? '≈ ' : ''}${formatMoney(summary.total)}`;
   }
   
   async function enrichBalances(balances) {
     return Promise.all(balances.map(async (balance) => {
       const currency = String(balance.currency || '').toUpperCase();
       const amount = Number(balance.amount) || 0;
       const avgEntry = Number(balance.avg_entry_price) || 0;
       let price = 1;
       if (currency !== 'USDT') price = await getSymbolPrice(`${currency}-USDT`);
       const value = price == null ? null : amount * price;
       const cost = avgEntry > 0 ? avgEntry * amount : null;
       const upnl = currency !== 'USDT' && price != null && avgEntry > 0 ? (price - avgEntry) * amount : null;
       return { currency, amount, avgEntry, price, value, cost, upnl };
     }));
   }
   
   function summarizeBalances(items) {
     let total = 0, usdt = 0, assets = 0, upnl = 0, costBasis = 0, missing = 0, positions = 0;
     items.forEach((item) => {
       if (item.currency === 'USDT') {
         usdt = item.amount;
         total += item.amount;
         return;
       }
       if (item.amount > 0) positions += 1;
       if (item.value == null) missing += 1;
       else { total += item.value; assets += item.value; }
       if (item.upnl != null) upnl += item.upnl;
       if (item.cost != null) costBasis += item.cost;
     });
     return {
       total, usdt, assets, upnl, missing, positions,
       upnlPct: costBasis > 0 ? (upnl / costBasis) * 100 : null,
     };
   }
   
   function assetsRowsHtml(items, summary) {
     const sorted = [...items].sort((a, b) => {
       if (a.currency === 'USDT') return -1;
       if (b.currency === 'USDT') return 1;
       const aValue = a.value == null ? -1 : a.value;
       const bValue = b.value == null ? -1 : b.value;
       if (aValue !== bValue) return bValue - aValue;
       return a.currency.localeCompare(b.currency);
     });
     if (!sorted.length) {
       return '<tr><td colspan="7" class="table-empty">Нет активов</td></tr>';
     }
     return sorted.map((item) => {
       const share = item.value != null && summary.total > 0 ? (item.value / summary.total) * 100 : null;
       const pnlClass = item.upnl == null ? 'muted' : item.upnl >= 0 ? 'text-up' : 'text-down';
       const pnlText = item.upnl == null ? '—' : formatSignedMoney(item.upnl);
       const shareText = share == null ? '—' : `${share.toFixed(2)}%`;
       const shareWidth = share == null ? 0 : Math.min(100, Math.max(0, share));
       return `
         <tr>
           <td>
             <div class="asset-code">${escapeHtml(item.currency)}</div>
             <div class="asset-quote">${item.currency === 'USDT' ? 'Свободные средства' : '/ USDT'}</div>
           </td>
           <td class="num">${formatQty(item.amount)}</td>
           <td class="num">${item.price != null ? `$${formatPrice(item.price)}` : '—'}</td>
           <td class="num">${item.value != null ? formatMoney(item.value) : '—'}</td>
           <td class="num">${item.currency !== 'USDT' && item.avgEntry > 0 ? `$${formatPrice(item.avgEntry)}` : '—'}</td>
           <td class="num ${pnlClass}">${pnlText}</td>
           <td class="num share-cell">
             <span class="share-value">${shareText}</span>
             ${share != null ? `<span class="share-bar"><i style="width:${shareWidth.toFixed(2)}%"></i></span>` : ''}
           </td>
         </tr>`;
     }).join('');
   }
   
   function renderAllocation(items, summary) {
     const valued = items
       .filter((item) => item.value != null && item.value > 0)
       .sort((a, b) => {
         if (a.currency === 'USDT') return -1;
         if (b.currency === 'USDT') return 1;
         return b.value - a.value;
       });
     if (!valued.length || !(summary.total > 0)) {
       allocationBar.innerHTML = '<div class="allocation-empty">Нет данных для структуры портфеля</div>';
       allocationLegend.innerHTML = '';
       allocationNote.textContent = '';
       return;
     }
     const colors = ['#4ade80', '#22d3ee', '#fbbf24', '#a78bfa', '#60a5fa', '#f472b6', '#fb923c', '#2dd4bf'];
     let colorIndex = 1;
     const segments = valued.map((item) => {
       const pct = (item.value / summary.total) * 100;
       const color = item.currency === 'USDT' ? colors[0] : colors[(colorIndex++ % (colors.length - 1)) + 1];
       return { ...item, pct, color };
     });
     allocationBar.innerHTML = segments.map((seg) =>
       `<div class="allocation-seg" style="width:${seg.pct.toFixed(2)}%;background:${seg.color}"
             title="${escapeHtml(seg.currency)} · ${seg.pct.toFixed(2)}% · ${formatMoney(seg.value)}"></div>`
     ).join('');
     allocationLegend.innerHTML = segments.map((seg) =>
       `<span class="allocation-chip"><i style="background:${seg.color}"></i>${escapeHtml(seg.currency)} <b class="mono">${seg.pct.toFixed(1)}%</b></span>`
     ).join('');
     allocationNote.textContent = `${segments.length} актив(ов)${summary.missing ? ' · часть цен недоступна' : ''}`;
   }
   
   function renderStats(summary) {
     statTotal.textContent = `${summary.missing ? '≈ ' : ''}${formatMoney(summary.total)}`;
     statTotalSub.textContent = `Активов с балансом: ${summary.positions}`;
     statUsdt.textContent = formatMoney(summary.usdt);
     statAssets.textContent = formatMoney(summary.assets);
     statAssetsSub.textContent = summary.total > 0
       ? `${((summary.assets / summary.total) * 100).toFixed(2)}% портфеля`
       : '—';
     statUpnl.textContent = formatSignedMoney(summary.upnl);
     statUpnl.classList.remove('text-up', 'text-down');
     if (summary.upnl > 0) statUpnl.classList.add('text-up');
     if (summary.upnl < 0) statUpnl.classList.add('text-down');
     statUpnlSub.textContent = summary.upnlPct != null
       ? `${summary.upnlPct >= 0 ? '+' : ''}${summary.upnlPct.toFixed(2)}% к средней`
       : 'По средней цене входа';
   }
   
   function renderPortfolio(items, summary) {
     const rows = assetsRowsHtml(items, summary);
     $('balances-body').innerHTML = rows;
     $('account-balances-body').innerHTML = rows;
     renderStats(summary);
     renderAllocation(items, summary);
     updateBadge(summary);
     tabAssetsCount.textContent = String(items.length);
     accountAssetsCount.textContent = `${items.length} актив(ов)`;
     const notes = $$('.balances-note');
     if (summary.missing > 0) {
       notes.forEach((note) => {
         note.textContent = `Не удалось получить цену для ${summary.missing} актива(ов). Итоговая стоимость рассчитана без них.`;
         note.classList.remove('hidden');
       });
     } else {
       notes.forEach((note) => note.classList.add('hidden'));
     }
     syncOrderSymbols();
     updateOrderEstimates();
   }
   
   function setAssetsLoading() {
     const row = '<tr><td colspan="7" class="table-empty">Загрузка балансов…</td></tr>';
     $('balances-body').innerHTML = row;
     $('account-balances-body').innerHTML = row;
     $$('.balances-note').forEach((note) => note.classList.add('hidden'));
   }
   
   function setAssetsError(message) {
     const row = `<tr><td colspan="7" class="table-empty">${escapeHtml(message || 'Не удалось загрузить балансы')}</td></tr>`;
     $('balances-body').innerHTML = row;
     $('account-balances-body').innerHTML = row;
     $$('.balances-note').forEach((note) => note.classList.add('hidden'));
   }
   
   async function loadPortfolio(options = {}) {
     const silent = Boolean(options.silent);
     if (!getToken()) {
       applyAuthUI(false);
       return;
     }
     const requestId = ++portfolioRequestId;
     if (!silent) setAssetsLoading();
     try {
       const response = await authFetch(`${API_BASE_URL}/trading/balances`);
       if (!response) return;
       const data = await response.json().catch(() => null);
       if (!response.ok) throw new Error(parseErrorDetail(data, response.status));
       if (requestId !== portfolioRequestId) return;
       const balances = Array.isArray(data) ? data : [];
       balancesCache = new Map(balances.map((item) => [String(item.currency).toUpperCase(), item]));
       const enriched = await enrichBalances(balances);
       if (requestId !== portfolioRequestId) return;
       portfolioSummary = summarizeBalances(enriched);
       renderPortfolio(enriched, portfolioSummary);
       setUpdated();
     } catch (error) {
       if (requestId !== portfolioRequestId) return;
       if (!silent) {
         setAssetsError(error.message);
         setUpdated('Ошибка загрузки портфеля');
       } else {
         setUpdated('Не удалось обновить портфель');
       }
     }
   }
   
   /* ═══════════ Ордера ═══════════ */
   function ordersRowsHtml(items) {
     if (!items.length) {
       return '<tr><td colspan="9" class="table-empty">Сделок пока нет — совершите первую в панели «Трейдинг»</td></tr>';
     }
     const statusLabels = { filled: 'Исполнен', open: 'Открыт', cancelled: 'Отменён' };
     return items.map((order) => {
       const side = String(order.side || '').toLowerCase();
       const status = String(order.status || '').toLowerCase();
       const pnlNumber = order.realized_pnl == null ? null : Number(order.realized_pnl);
       const pnlClass = pnlNumber == null ? 'muted' : pnlNumber > 0 ? 'text-up' : pnlNumber < 0 ? 'text-down' : 'muted';
       const statusClass = ['filled', 'open', 'cancelled'].includes(status) ? `badge-${status}` : 'badge-cancelled';
       return `
         <tr>
           <td>${escapeHtml(formatDateTime(order.created_at))}</td>
           <td class="asset-code">${escapeHtml(order.symbol)}</td>
           <td><span class="badge ${side === 'buy' ? 'badge-buy' : 'badge-sell'}">${side === 'buy' ? 'Покупка' : 'Продажа'}</span></td>
           <td class="muted">${order.order_type === 'limit' ? 'Лимит' : 'Маркет'}</td>
           <td><span class="badge ${statusClass}">${statusLabels[status] || escapeHtml(status)}</span></td>
           <td class="num">${formatQty(order.quantity)}</td>
           <td class="num">$${formatPrice(order.price)}</td>
           <td class="num">${formatMoney(order.total_usdt)}</td>
           <td class="num ${pnlClass}">${pnlNumber == null ? '—' : formatSignedMoney(pnlNumber)}</td>
         </tr>`;
     }).join('');
   }
   
   function renderOrders(items) {
     const rows = ordersRowsHtml(items);
     $('orders-body').innerHTML = rows;
     $('account-orders-body').innerHTML = rows;
     tabOrdersCount.textContent = String(ordersTotal);
     accountOrdersTotal.textContent = ordersTotal ? `Всего: ${ordersTotal}` : '';
     const chips = [ordersPnlSummary, accountOrdersPnl];
     const hasPnl = items.some((order) => order.realized_pnl != null);
     if (!hasPnl) {
       chips.forEach((chip) => chip.classList.add('hidden'));
       return;
     }
     const pagePnl = items.reduce((sum, order) => order.realized_pnl == null ? sum : sum + Number(order.realized_pnl), 0);
     chips.forEach((chip) => {
       chip.textContent = `PnL страницы: ${formatSignedMoney(pagePnl)}`;
       chip.classList.remove('hidden', 'text-up', 'text-down');
       if (pagePnl > 0) chip.classList.add('text-up');
       if (pagePnl < 0) chip.classList.add('text-down');
     });
   }
   
   function updateOrdersPagination() {
     const controls = [
       [ordersPaginationInfo, ordersPrevBtn, ordersNextBtn],
       [accountOrdersPaginationInfo, accountOrdersPrevBtn, accountOrdersNextBtn],
     ];
     controls.forEach(([info, prev, next]) => {
       if (ordersTotal === 0) {
         info.textContent = '0 из 0';
         prev.disabled = true;
         next.disabled = true;
         return;
       }
       const from = ordersOffset + 1;
       const to = Math.min(ordersOffset + ordersItems.length, ordersTotal);
       info.textContent = `${from}–${to} из ${ordersTotal}`;
       prev.disabled = ordersOffset === 0;
       next.disabled = ordersOffset + ORDERS_LIMIT >= ordersTotal;
     });
   }
   
   function setOrdersLoading() {
     const row = '<tr><td colspan="9" class="table-empty">Загрузка ордеров…</td></tr>';
     $('orders-body').innerHTML = row;
     $('account-orders-body').innerHTML = row;
     [ordersPnlSummary, accountOrdersPnl].forEach((chip) => chip.classList.add('hidden'));
   }
   
   function setOrdersError(message) {
     const row = `<tr><td colspan="9" class="table-empty">${escapeHtml(message || 'Не удалось загрузить ордера')}</td></tr>`;
     $('orders-body').innerHTML = row;
     $('account-orders-body').innerHTML = row;
     [ordersPnlSummary, accountOrdersPnl].forEach((chip) => chip.classList.add('hidden'));
   }
   
   async function loadOrders(options = {}) {
     const silent = Boolean(options.silent);
     if (!getToken()) return;
     const requestId = ++ordersRequestId;
     if (!silent) setOrdersLoading();
     try {
       const response = await authFetch(`${API_BASE_URL}/trading/orders?limit=${ORDERS_LIMIT}&offset=${ordersOffset}`);
       if (!response) return;
       const data = await response.json().catch(() => null);
       if (!response.ok) throw new Error(parseErrorDetail(data, response.status));
       if (requestId !== ordersRequestId) return;
       ordersTotal = Number(data.total) || 0;
       const items = Array.isArray(data.items) ? data.items : [];
       if (!items.length && ordersTotal > 0 && ordersOffset > 0) {
         ordersOffset = Math.max(0, Math.floor((ordersTotal - 1) / ORDERS_LIMIT) * ORDERS_LIMIT);
         return loadOrders({ silent });
       }
       ordersItems = items;
       renderOrders(items);
       updateOrdersPagination();
       setUpdated();
     } catch (error) {
       if (requestId !== ordersRequestId) return;
       if (!silent) {
         setOrdersError(error.message);
         setUpdated('Ошибка загрузки ордеров');
       } else {
         setUpdated('Не удалось обновить ордера');
       }
     }
   }
   
   function ordersPrev() {
     if (ordersOffset === 0) return;
     ordersOffset = Math.max(0, ordersOffset - ORDERS_LIMIT);
     loadOrders();
   }
   function ordersNext() {
     if (ordersOffset + ORDERS_LIMIT >= ordersTotal) return;
     ordersOffset += ORDERS_LIMIT;
     loadOrders();
   }
   ordersPrevBtn.addEventListener('click', ordersPrev);
   ordersNextBtn.addEventListener('click', ordersNext);
   accountOrdersPrevBtn.addEventListener('click', ordersPrev);
   accountOrdersNextBtn.addEventListener('click', ordersNext);
   
   /* ═══════════ Нижние вкладки ═══════════ */
   function setBottomTab(tab) {
     bottomTab = tab;
     tabBtnAssets.classList.toggle('active', tab === 'assets');
     tabBtnOrders.classList.toggle('active', tab === 'orders');
     tabBtnAssets.setAttribute('aria-selected', String(tab === 'assets'));
     tabBtnOrders.setAttribute('aria-selected', String(tab === 'orders'));
     paneAssets.classList.toggle('hidden', tab !== 'assets');
     paneOrders.classList.toggle('hidden', tab !== 'orders');
   }
   tabBtnAssets.addEventListener('click', () => setBottomTab('assets'));
   tabBtnOrders.addEventListener('click', () => setBottomTab('orders'));
   
   async function manualRefresh(button) {
     if (!getToken()) return;
     button.disabled = true;
     button.classList.add('spinning');
     try {
       await Promise.allSettled([loadPortfolio(), loadOrders()]);
     } finally {
       button.disabled = false;
       button.classList.remove('spinning');
     }
   }
   bottomRefreshBtn.addEventListener('click', () => manualRefresh(bottomRefreshBtn));
   accountRefreshBtn.addEventListener('click', () => manualRefresh(accountRefreshBtn));
   
   /* ═══════════ Форма сделки ═══════════ */
   function getBaseCurrency() {
     return currentSymbol.split('-')[0] || currentSymbol;
   }
   
   function getUsdtAvailable() {
     const balance = balancesCache.get('USDT');
     return balance ? Number(balance.amount) || 0 : 0;
   }
   
   function getOrderMaxUsdt() {
     if (orderSide === 'buy') return getUsdtAvailable();
     const balance = balancesCache.get(getBaseCurrency());
     const quantity = balance ? Number(balance.amount) || 0 : 0;
     return currentSymbolPrice != null ? quantity * currentSymbolPrice : 0;
   }
   
   function syncSlider(pct) {
     const value = Math.max(0, Math.min(100, Math.round(pct)));
     orderPercent.value = String(value);
     orderPercent.style.setProperty('--fill', `${value}%`);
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
         .map((symbol) => `<option value="${escapeHtml(symbol)}">${escapeHtml(symbol)}</option>`)
         .join('');
     }
     if (seen.has(currentSymbol)) orderSymbolSelect.value = currentSymbol;
   }
   
   function updateOrderSubmitLabel() {
    orderSubmit.textContent = orderSide === 'buy' ? 'Купить' : 'Продать';
  }
   
   function updateOrderEstimates(skipSliderSync = false) {
     const amount = Number(orderAmount.value);
     const price = currentSymbolPrice;
     const base = getBaseCurrency();
     orderPrice.textContent = price != null ? `$${formatPrice(price)}` : '—';
     orderQuantity.textContent = amount > 0 && price != null && price > 0
       ? `≈ ${formatQty(amount / price)} ${base}`
       : '—';
   
     let exceeds = false;
     let max = 0;
     if (orderSide === 'buy') {
       const available = getUsdtAvailable();
       max = available;
       orderAvailable.textContent = formatMoney(available);
       exceeds = amount > 0 && amount > available + EPS;
     } else {
       const balance = balancesCache.get(base);
       const quantity = balance ? Number(balance.amount) || 0 : 0;
       max = price != null ? quantity * price : 0;
       orderAvailable.textContent = price != null
         ? `${formatQty(quantity)} ${base} (${formatMoney(max)})`
         : `${formatQty(quantity)} ${base}`;
       exceeds = amount > 0 && price != null && amount > max + EPS;
     }
     orderAvailable.classList.toggle('text-down', exceeds);
   
     const canPercent = max > 0 && (orderSide === 'buy' || price != null);
     orderPercent.disabled = !canPercent;
     quickAmountButtons.forEach((button) => { button.disabled = !canPercent; });
   
     if (!skipSliderSync) {
       const pct = canPercent && amount > 0 ? Math.min(100, Math.round((amount / max) * 100)) : 0;
       syncSlider(pct);
     }
   }
   
   function applyOrderPercent(percent) {
     const max = getOrderMaxUsdt();
     if (!(max > 0)) {
       orderAmount.value = '';
       syncSlider(0);
       updateOrderEstimates(true);
       return;
     }
     const value = Math.floor(((max * percent) / 100) * 100) / 100;
     orderAmount.value = value > 0 ? value.toFixed(2) : '';
     syncSlider(percent);
     updateOrderEstimates(true);
   }
   
   function setOrderSide(side) {
     orderSide = side === 'sell' ? 'sell' : 'buy';
     sideTabButtons.forEach((tab) => {
       const active = tab.dataset.side === orderSide;
       tab.classList.toggle('active', active);
       tab.setAttribute('aria-selected', String(active));
     });
     orderSubmit.classList.remove('btn-buy', 'btn-sell');
     orderSubmit.classList.add(orderSide === 'buy' ? 'btn-buy' : 'btn-sell');
     updateOrderSubmitLabel();
     updateOrderEstimates();
   }
   
   sideTabButtons.forEach((tab) => tab.addEventListener('click', () => setOrderSide(tab.dataset.side)));
   quickAmountButtons.forEach((button) =>
     button.addEventListener('click', () => applyOrderPercent(Number(button.dataset.percent)))
   );
   orderPercent.addEventListener('input', () => {
     const pct = Number(orderPercent.value);
     syncSlider(pct);
     const max = getOrderMaxUsdt();
     const value = Math.floor(((max * pct) / 100) * 100) / 100;
     orderAmount.value = value > 0 ? value.toFixed(2) : '';
     updateOrderEstimates(true);
   });
   orderAmount.addEventListener('input', () => updateOrderEstimates(false));
   orderSymbolSelect.addEventListener('change', () => selectSymbol(orderSymbolSelect.value));
   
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
       if (amount > getUsdtAvailable() + EPS) {
         showOrderError('Недостаточно USDT для покупки');
         return;
       }
     } else {
       const balance = balancesCache.get(base);
       const quantity = balance ? Number(balance.amount) || 0 : 0;
       if (currentSymbolPrice != null && amount > quantity * currentSymbolPrice + EPS) {
         showOrderError(`Недостаточно ${base} для продажи`);
         return;
       }
     }
   
     orderSubmitting = true;
     orderSubmit.disabled = true;
     orderSubmit.textContent = 'Отправка…';
     try {
       const response = await authFetch(`${API_BASE_URL}/trading/orders`, {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ symbol, side, amount_usdt: amount.toFixed(8) }),
       });
       if (!response) return;
       const data = await response.json().catch(() => null);
       if (!response.ok) {
         showOrderError(parseErrorDetail(data, response.status));
         return;
       }
       orderAmount.value = '';
       syncSlider(0);
       hideOrderError();
       const quantity = data && data.quantity ? formatQty(data.quantity) : '';
       const price = data && data.price != null ? ` по $${formatPrice(data.price)}` : '';
       showToast(`${side === 'buy' ? 'Куплено' : 'Продано'} ${quantity} ${base}${price}`);
       ordersOffset = 0;
       await Promise.allSettled([loadPortfolio({ silent: true }), loadOrders()]);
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
   
   /* ═══════════ Сброс состояния аккаунта ═══════════ */
   function resetTradingState() {
     portfolioRequestId += 1;
     ordersRequestId += 1;
     balancesCache = new Map();
     portfolioSummary = null;
     ordersOffset = 0;
     ordersTotal = 0;
     ordersItems = [];
   
     $('balances-body').innerHTML = '';
     $('account-balances-body').innerHTML = '';
     $('orders-body').innerHTML = '';
     $('account-orders-body').innerHTML = '';
     $$('.balances-note').forEach((note) => note.classList.add('hidden'));
     [ordersPnlSummary, accountOrdersPnl].forEach((chip) => {
       chip.classList.add('hidden');
       chip.textContent = '';
     });
   
     statTotal.textContent = '—';
     statTotalSub.textContent = '—';
     statUsdt.textContent = '—';
     statAssets.textContent = '—';
     statAssetsSub.textContent = '—';
     statUpnl.textContent = '—';
     statUpnlSub.textContent = 'По средней цене входа';
     statUpnl.classList.remove('text-up', 'text-down');
   
     allocationBar.innerHTML = '';
     allocationLegend.innerHTML = '';
     allocationNote.textContent = '';
     tabAssetsCount.textContent = '0';
     tabOrdersCount.textContent = '0';
     accountAssetsCount.textContent = '';
     accountOrdersTotal.textContent = '';
     bottomUpdated.textContent = '';
     accountUpdated.textContent = '';
   
     orderAmount.value = '';
     syncSlider(0);
     hideOrderError();
     orderAvailable.classList.remove('text-down');
     orderSymbolSelect.dataset.signature = '';
     setBottomTab('assets');
     syncOrderSymbols();
     updateOrderEstimates();
     updateOrdersPagination();
   }
   
   /* ═══════════ Автообновление и старт ═══════════ */
   async function refreshLoop() {
     await Promise.allSettled([loadTickers(), loadCandles(false)]);
     await refreshOrderQuote(false);
     if (getToken()) {
       await Promise.allSettled([loadPortfolio({ silent: true }), loadOrders({ silent: true })]);
     }
   }
   
   async function init() {
     if (!location.hash) history.replaceState(null, '', '#/trade');
     renderRoute(routeFromHash());
   
     syncOrderSymbols();
     setOrderSide('buy');
     setBottomTab('assets');
     renderLegend(null);
   
     const marketPromise = Promise.allSettled([loadTickers(), loadCandles(true)]);
     const loggedIn = await checkAuthStatus();
     await marketPromise;
     await refreshOrderQuote();
     if (loggedIn && getToken()) {
       await Promise.allSettled([loadPortfolio(), loadOrders()]);
     }
     setInterval(refreshLoop, REFRESH_INTERVAL_MS);
   }
   
   init();