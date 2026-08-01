import { initAdminPanel } from './admin-panel.js';
import { toast, showToast } from './toast.js';
import './loading.js';
import './errorHandler.js';

// Telegram WebApp initialization
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

const initData = tg?.initData || '';

// Image preloading cache
const imageCache = new Map();

// Preload image function
function preloadImage(url) {
  if (!url || imageCache.has(url)) return Promise.resolve();
  
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      imageCache.set(url, true);
      resolve();
    };
    img.onerror = () => {
      // Don't cache failed images so we can retry
      resolve(); // Resolve anyway to not block
    };
    img.src = url;
  });
}

// Preload multiple images
function preloadImages(urls) {
  urls.forEach(url => preloadImage(url));
}

// Console Log Interceptor for Admin Panel
(function interceptConsole() {
  const originalConsole = {
    log: console.log,
    error: console.error,
    warn: console.warn,
    info: console.info
  };
  
  const MAX_LOGS = 100;
  
  function storeLog(type, args) {
    try {
      const logs = JSON.parse(localStorage.getItem('browserConsoleLogs') || '[]');
      const message = args.map(arg => {
        if (typeof arg === 'object') {
          try {
            return JSON.stringify(arg);
          } catch (e) {
            return String(arg);
          }
        }
        return String(arg);
      }).join(' ');
      
      logs.push({
        type,
        message,
        timestamp: new Date().toISOString(),
        source: 'BROWSER'
      });
      
      // Keep only last MAX_LOGS
      if (logs.length > MAX_LOGS) {
        logs.splice(0, logs.length - MAX_LOGS);
      }
      
      localStorage.setItem('browserConsoleLogs', JSON.stringify(logs));
    } catch (e) {
      // Ignore storage errors
    }
  }
  
  console.log = function(...args) {
    originalConsole.log.apply(console, args);
    storeLog('log', args);
  };
  
  console.error = function(...args) {
    originalConsole.error.apply(console, args);
    storeLog('error', args);
  };
  
  console.warn = function(...args) {
    originalConsole.warn.apply(console, args);
    storeLog('warn', args);
  };
  
  console.info = function(...args) {
    originalConsole.info.apply(console, args);
    storeLog('info', args);
  };
})();

// Application State
let selectedCategory = null;
let selectedProduct = null;
let selectedMlbbMarket = localStorage.getItem('byzen_mlbb_market') || 'uzb';
let allProducts = [];
let mlbbMarkets = [];
let checkedTargets = {};
let me = null;
let isAdmin = false;
let lang = localStorage.getItem('byzen_lang') || 'uz';
let theme = localStorage.getItem('byzen_theme') || 'dark';
let adminPanel = null;
let currentHistoryFilter = 'all';

// Fallback categories (used if API fails)
const FALLBACK_CATEGORIES = [
  { id: 'mlbb', icon: '🎮', title: { uz: 'Mobile Legends', ru: 'Mobile Legends' }, hint: { uz: 'Diamond paketlari', ru: 'Пакеты алмазов' } },
  { id: 'pubg', icon: '⚡', title: { uz: 'PUBG Mobile', ru: 'PUBG Mobile' }, hint: { uz: 'UC paketlari', ru: 'Пакеты UC' } },
  { id: 'freefire', icon: '☄', title: { uz: 'Free Fire', ru: 'Free Fire' }, hint: { uz: 'Diamond paketlari', ru: 'Пакеты алмазов' } },
  { id: 'deltaforce', icon: '🎯', title: { uz: 'Delta Force', ru: 'Delta Force' }, hint: { uz: 'Gold paketlari', ru: 'Пакеты золота' } },
  { id: 'arenabreakout', icon: '🏆', title: { uz: 'Arena Breakout', ru: 'Arena Breakout' }, hint: { uz: 'Gold paketlari', ru: 'Пакеты золота' } },
  { id: 'standoff2', icon: '🔫', title: { uz: 'Standoff 2', ru: 'Standoff 2' }, hint: { uz: 'Gold paketlari', ru: 'Пакеты золота' } },
  { id: 'stars', icon: '✨', title: { uz: 'Telegram Stars', ru: 'Telegram Stars' }, hint: { uz: 'Stars to‘ldirish', ru: 'Пополнение Stars' } },
  { id: 'premium', icon: '💠', title: { uz: 'Premium', ru: 'Premium' }, hint: { uz: 'Telegram Premium', ru: 'Telegram Premium' } }
];

let categories = [...FALLBACK_CATEGORIES];

// Fetch categories from API
async function fetchCategories() {
  try {
    const response = await api('/categories');
    if (response && response.length > 0) {
      categories = response.map(cat => ({
        id: cat.id,
        icon: cat.icon,
        title: { uz: cat.name, ru: cat.name },
        hint: { uz: cat.name, ru: cat.name },
        image_url: cat.image_url || null
      }));
      console.log('Categories fetched from API:', categories);
    } else {
      console.log('No categories from API, using fallback');
      categories = [...FALLBACK_CATEGORIES];
    }
  } catch (error) {
    console.error('Failed to fetch categories, using fallback:', error);
    categories = [...FALLBACK_CATEGORIES];
  }
}

// Global function to refresh categories (called by admin panel)
window.refreshCategories = async function() {
  await fetchCategories();
  renderCategories();
};

const i18n = {
  uz: {
    title: "O'yin va Telegram top-up",
    balance: 'Balans',
    balanceHint: 'Hisobingiz va depozit tarixi.',
    deposit: 'Depozit',
    promo: 'Promo',
    orders: 'Tarix',
    popular: "O'yinlar",
    popularHint: "Kerakli xizmatni tanlang, keyin paketni ko'rasiz.",
    catalog: 'Katalog',
    catalogHint: "Avval bo'limni tanlang.",
    ordersHint: 'Oxirgi buyurtmalar holati.',
    profile: 'Profil',
    profileHint: 'Hisobingiz va sozlamalar.',
    username: 'Username',
    referral: 'Referral kod',
    language: 'Til',
    languageHint: 'Interfeys tilini tanlang.',
    adminPanel: 'Admin panel',
    adminHint: "Bu bo'lim faqat admin Telegram ID uchun ko'rinadi.",
    adminDialogText: "To'liq admin boshqaruvi Telegram bot ichidagi /admin buyrug'i orqali ishlaydi.",
    open: 'Ochish',
    home: 'Asosiy',
    back: 'Orqaga',
    cancel: 'Bekor qilish',
    confirm: 'Tasdiqlash',
    confirmPurchase: 'Sotib olishni tasdiqlash',
    send: 'Yuborish',
    redeem: 'Ishlatish',
    close: 'Yopish',
    buy: 'Sotib olish',
    package: 'paket',
    noOrders: "Hali buyurtmalar yo'q.",
    telegramOnly: 'Telegram ichida oching',
    depositHint: "Summani kiriting, admin tasdiqlagandan keyin balans to'ldiriladi.",
    created: 'Yaratildi',
    orderCreated: 'Buyurtma qabul qilindi.',
    promoRedeemed: 'Promo kod ishlatildi.',
    minAmount: 'Summani to‘g‘ri kiriting.',
    playerId: 'Player/User ID',
    telegramUsername: 'Telegram username',
    serverId: 'Server ID',
    amount: 'Summa',
    loading: 'Yuklanmoqda...',
    refreshing: 'Yangilanmoqda...',
    check: 'Tekshirish',
    checkHint: 'ID kiriting va tekshiring. Nickname chiqqandan keyin paket tanlang.',
    usernameHint: 'Telegram username kiriting va tekshiring.',
    checked: 'Tekshirildi',
    checkFirst: 'Avval ID yoki username tekshiring.',
    nickname: 'Nickname',
    changeId: "O'zgartirish",
    marketUzb: 'UZB / Global',
    marketGlobal: 'Global',
    marketPh: 'UZB / PH',
    wrongMarket: 'Bu ID uchun boshqa server tanlang.',
    adminDeposits: 'Depozitlar',
    adminOrders: 'Buyurtmalar',
    adminProducts: 'Mahsulotlar',
    adminPromos: 'Promo kodlar',
    adminBroadcast: 'Xabar yuborish',
    adminUsers: 'Foydalanuvchilar',
    adminApprove: 'Tasdiqlash',
    adminNoPending: 'Kutilayotgan depozit yo‘q',
    adminAddProduct: 'Qo‘shish',
    adminAddPromo: 'Promo yaratish',
    adminActivate: 'Yoqish',
    adminDeactivate: 'O‘chirish',
    adminProductName: 'Mahsulot nomi',
    adminBroadcastHint: 'Barcha foydalanuvchilarga xabar',
    adminSent: 'Yuborildi',
    historyAll: 'Barchasi',
    historyPayments: 'To\'lovlar',
    historyTopups: 'Top-uplar',
    historyRejected: 'Rad etilgan',
    historyCompleted: 'Tugatilgan',
    historyPending: 'Kutilmoqda',
    historyBonuses: 'Bonuslar'
  },
  ru: {
    title: 'Игровой и Telegram top-up',
    balance: 'Баланс',
    deposit: 'Пополнить',
    promo: 'Промо',
    orders: 'Заказы',
    popular: 'Популярные разделы',
    popularHint: 'Выберите услугу, затем откроются пакеты.',
    catalog: 'Каталог',
    catalogHint: 'Сначала выберите раздел.',
    ordersHint: 'Статусы последних заказов.',
    profile: 'Профиль',
    profileHint: 'Ваш аккаунт и настройки.',
    username: 'Username',
    referral: 'Реферальный код',
    language: 'Язык',
    languageHint: 'Выберите язык интерфейса.',
    adminPanel: 'Админ панель',
    adminHint: 'Этот раздел виден только Telegram ID администратора.',
    adminDialogText: 'Полное управление доступно в Telegram-боте через команду /admin.',
    open: 'Открыть',
    home: 'Главная',
    back: 'Назад',
    cancel: 'Отмена',
    confirm: 'Подтвердить',
    confirmPurchase: 'Подтвердить покупку',
    send: 'Отправить',
    redeem: 'Активировать',
    close: 'Закрыть',
    buy: 'Купить',
    package: 'пакет',
    noOrders: 'Заказов пока нет.',
    telegramOnly: 'Откройте внутри Telegram',
    depositHint: 'Введите сумму. Баланс пополнится после подтверждения админом.',
    created: 'Создано',
    orderCreated: 'Заказ принят.',
    promoRedeemed: 'Промокод активирован.',
    minAmount: 'Введите корректную сумму.',
    playerId: 'Player/User ID',
    telegramUsername: 'Telegram username',
    serverId: 'Server ID',
    amount: 'Сумма',
    loading: 'Загрузка...',
    refreshing: 'Обновление...',
    check: 'Проверить',
    checkHint: 'Введите ID и проверьте. После ника выберите пакет.',
    usernameHint: 'Введите Telegram username и проверьте.',
    checked: 'Проверено',
    checkFirst: 'Сначала проверьте ID или username.',
    nickname: 'Ник',
    changeId: 'Изменить',
    marketUzb: 'UZB / Global',
    marketGlobal: 'Global',
    marketPh: 'UZB / PH',
    wrongMarket: 'Для этого ID выберите другой сервер.',
    adminDeposits: 'Депозиты',
    adminOrders: 'Заказы',
    adminProducts: 'Товары',
    adminPromos: 'Промокоды',
    adminBroadcast: 'Рассылка',
    adminUsers: 'Пользователи',
    adminApprove: 'Подтвердить',
    adminNoPending: 'Нет ожидающих депозитов',
    adminAddProduct: 'Добавить',
    adminAddPromo: 'Создать промо',
    adminActivate: 'Включить',
    adminDeactivate: 'Отключить',
    adminProductName: 'Название товара',
    adminBroadcastHint: 'Сообщение всем пользователям',
    adminSent: 'Отправлено',
    historyAll: 'Все',
    historyPayments: 'Платежи',
    historyTopups: 'Пополнения',
    historyRejected: 'Отклоненные',
    historyCompleted: 'Завершенные',
    historyPending: 'Ожидающие',
    historyBonuses: 'Бонусы'
  },
  en: {
    title: 'Game and Telegram top-up',
    balance: 'Balance',
    balanceHint: 'Your account and deposit history.',
    deposit: 'Deposit',
    promo: 'Promo',
    orders: 'History',
    popular: 'O\'yinlar',
    popularHint: 'Select the service, then you will see the packages.',
    catalog: 'Catalog',
    catalogHint: 'First select a section.',
    ordersHint: 'Status of recent orders.',
    profile: 'Profile',
    profileHint: 'Your account and settings.',
    username: 'Username',
    referral: 'Referral code',
    language: 'Language',
    languageHint: 'Select interface language.',
    adminPanel: 'Admin panel',
    adminHint: 'This section is visible only for admin Telegram ID.',
    adminDialogText: 'Full management is available in Telegram bot via /admin command.',
    open: 'Open',
    home: 'Home',
    back: 'Back',
    cancel: 'Cancel',
    confirm: 'Confirm',
    confirmPurchase: 'Confirm purchase',
    send: 'Send',
    redeem: 'Redeem',
    close: 'Close',
    buy: 'Buy',
    package: 'package',
    noOrders: 'No orders yet.',
    telegramOnly: 'Open inside Telegram',
    depositHint: 'Enter amount. Balance will be filled after admin confirmation.',
    created: 'Created',
    orderCreated: 'Order accepted.',
    promoRedeemed: 'Promo code redeemed.',
    minAmount: 'Enter correct amount.',
    playerId: 'Player/User ID',
    telegramUsername: 'Telegram username',
    serverId: 'Server ID',
    amount: 'Amount',
    loading: 'Loading...',
    refreshing: 'Refreshing...',
    check: 'Check',
    checkHint: 'Enter ID and check. After nickname appears, select package.',
    usernameHint: 'Enter Telegram username and check.',
    checked: 'Checked',
    checkFirst: 'First check ID or username.',
    nickname: 'Nickname',
    changeId: 'Change',
    marketUzb: 'UZB / Global',
    marketGlobal: 'Global',
    marketPh: 'UZB / PH',
    wrongMarket: 'Select different server for this ID.',
    adminDeposits: 'Deposits',
    adminOrders: 'Orders',
    adminProducts: 'Products',
    adminPromos: 'Promo codes',
    adminBroadcast: 'Broadcast',
    adminUsers: 'Users',
    adminApprove: 'Approve',
    adminNoPending: 'No pending deposits',
    adminAddProduct: 'Add',
    adminAddPromo: 'Create promo',
    adminActivate: 'Activate',
    adminDeactivate: 'Deactivate',
    adminProductName: 'Product name',
    adminBroadcastHint: 'Message to all users',
    adminSent: 'Sent',
    historyAll: 'All',
    historyPayments: 'Payments',
    historyTopups: 'Top-ups',
    historyRejected: 'Rejected',
    historyCompleted: 'Completed',
    historyPending: 'Pending',
    historyBonuses: 'Bonuses'
  }
};

const $ = (selector) => document.querySelector(selector);
const productsEl = $('#products');
const ordersEl = $('#orders');
const homeCategories = $('#homeCategories');
const loadingScreen = $('#loadingScreen');
const pullRefresh = $('#pullRefresh');
const orderDialog = $('#orderDialog');
const promoDialog = $('#promoDialog');
const promoCode = $('#promoCode');

// Catalog view elements
const catalogView = $('#catalogView');
const catalogTitle = $('#catalogTitle');
const catalogHint = $('#catalogHint');
const backToCategories = $('#backToCategories');
const catalogProducts = $('#catalogProducts');
const catalogTargetCheckPanel = $('#catalogTargetCheckPanel');
const catalogCheckTitle = $('#catalogCheckTitle');
const catalogCheckHint = $('#catalogCheckHint');
const catalogCheckBadge = $('#catalogCheckBadge');
const catalogCheckPlayerField = $('#catalogCheckPlayerField');
const catalogCheckPlayerLabel = $('#catalogCheckPlayerLabel');
const catalogCheckPlayerId = $('#catalogCheckPlayerId');
const catalogCheckServerField = $('#catalogCheckServerField');
const catalogCheckServerId = $('#catalogCheckServerId');
const catalogCheckResult = $('#catalogCheckResult');
const catalogMlbbMarketTabs = $('#catalogMlbbMarketTabs');
const catalogVerifiedPlayerCard = $('#catalogVerifiedPlayerCard');
const catalogVerifiedDisplayName = $('#catalogVerifiedDisplayName');
const catalogVerifiedIdLine = $('#catalogVerifiedIdLine');
const catalogChangePlayerId = $('#catalogChangePlayerId');

// Game view elements
const gameView = $('#gameView');
const gameTitle = $('#gameTitle');
const gameHint = $('#gameHint');
const backToHome = $('#backToHome');
const gameProducts = $('#gameProducts');
const gameMlbbMarketTabs = $('#gameMlbbMarketTabs');

// Dialog elements
const dialogTitle = $('#dialogTitle');
const dialogSubtitle = $('#dialogSubtitle');
const playerLabel = $('#playerLabel');
const playerId = $('#playerId');
const serverField = $('#serverField');
const serverId = $('#serverId');

// Balance view elements
const balanceView = $('#balanceView');
const balanceAmount = $('#balanceAmount');
const balanceTransactions = $('#balanceTransactions');
const balanceDepositOpen = $('#balanceDepositOpen');

// Buy button
const buyButton = $('#buyButton');

function t(key) {
  return i18n[lang][key] || i18n.uz[key] || key;
}

function money(amount, currency = 'UZS') {
  return `${Number(amount || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${currency}`;
}

function parseFields(product) {
  try {
    return JSON.parse(product.fields_json || '[]');
  } catch {
    return [];
  }
}

async function api(path, options = {}) {
  const baseUrl = window.location.origin; // Use current origin (localhost or tunnel)
  const response = await fetch(`${baseUrl}/api${path}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      'x-telegram-init-data': initData,
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      const message = text.trim().slice(0, 200) || 'Request failed';
      throw new Error(/bad gateway/i.test(message) ? 'Server vaqtincha band. 5 soniyadan keyin qayta urinib ko‘ring.' : message);
    }
  }
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function translatePage() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    node.textContent = t(node.dataset.i18n);
  });
  document.querySelectorAll('.lang-button').forEach((button) => {
    button.classList.toggle('active', button.dataset.lang === lang);
  });
  renderCategories();
  if (selectedCategory) renderProducts(selectedCategory);
  if (selectedCategory) renderTargetCheck(selectedCategory);
  renderProfile();
}

function setView(view) {
  const currentView = document.querySelector('.view.active');
  const newView = $(`#${view}View`);
  const topCard = $('.top-card');
  
  if (currentView && currentView !== newView) {
    currentView.style.opacity = '0';
    currentView.style.transform = 'translateY(-20px)';
    
    setTimeout(() => {
      currentView.classList.remove('active');
      newView.classList.add('active');
      
      setTimeout(() => {
        newView.style.opacity = '1';
        newView.style.transform = 'translateY(0)';
      }, 50);
    }, 200);
  } else {
    newView.classList.add('active');
    setTimeout(() => {
      newView.style.opacity = '1';
      newView.style.transform = 'translateY(0)';
    }, 50);
  }
  
  document.querySelectorAll('.nav-item').forEach((button) => {
    button.classList.toggle('active', button.dataset.view === view);
  });
  
  // Hide top-card on all pages
  if (topCard) {
    topCard.classList.add('hidden');
  }
  
  // Render balance view when shown
  if (view === 'balance') {
    renderBalance();
  }
  
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderCategories() {
  // Render categories directly - no artificial delay needed
  const html = categories
    .map(
      (category) => `
        <button class="category-card" data-category="${category.id}">
          <span class="category-icon">${getCategoryIcon(category.id, category.image_url)}</span>
          <strong>${category.title[lang]}</strong>
        </button>
      `
    )
    .join('');
  homeCategories.innerHTML = html;

  // Re-attach event listeners for category cards
  document.querySelectorAll('.category-card').forEach((card) => {
    card.addEventListener('click', () => {
      const categoryId = card.dataset.category;
      selectedCategory = categoryId;
      renderProducts(categoryId);
    });
  });
}

function regionToMlbbMarket(region) {
  const code = String(region || '').trim().toUpperCase();
  if (code === 'UZ') return 'uzb';
  if (code === 'PH') return 'ph';
  if (code === 'RU') return 'ru';
  if (code === 'TR') return 'tr';
  if (code === 'ID') return 'id';
  if (code === 'SG') return 'sg';
  if (code === 'MY') return 'my';
  return 'global';
}

function marketLabel(marketId) {
  const flags = {
    'uzb': '🇺🇿',
    'ph': '🇵🇭',
    'ru': '🇷🇺',
    'tr': '🇹🇷',
    'id': '🇮🇩',
    'sg': '🇸🇬',
    'my': '🇲🇾',
    'global': '🌐'
  };
  const labels = {
    'uzb': t('marketUzb'),
    'ph': t('marketPh'),
    'ru': 'RU',
    'tr': 'TR',
    'id': 'ID',
    'sg': 'SG',
    'my': 'MY',
    'global': t('marketGlobal')
  };
  const flag = flags[marketId] || '';
  const label = labels[marketId] || marketId.toUpperCase();
  return `${flag} ${label}`.trim();
}

function renderMlbbMarketTabs() {
  const tabsElement = document.getElementById('gameMlbbMarketTabs');
  if (!tabsElement) return;

  // Only show market tabs for MLBB category
  if (selectedCategory !== 'mlbb') {
    tabsElement.classList.add('hidden');
    return;
  }

  // Get checked target to determine available markets
  const checked = checkedTargets['mlbb'];
  let availableMarkets = [];

  if (checked && checked.server) {
    // Only show the market that matches the detected server
    const serverCode = String(checked.server).trim().toUpperCase();
    const marketId = regionToMlbbMarket(serverCode);
    availableMarkets = [{ id: marketId }];
    // Auto-select this market
    selectedMlbbMarket = marketId;
    localStorage.setItem('byzen_mlbb_market', selectedMlbbMarket);
  } else {
    // Show all markets when no server is checked
    availableMarkets =
      mlbbMarkets.length > 0
        ? mlbbMarkets
        : [
            { id: 'uzb' },
            { id: 'global' },
            { id: 'ph' },
            { id: 'ru' },
            { id: 'tr' },
            { id: 'id' },
            { id: 'sg' },
            { id: 'my' }
          ];
  }

  // Remove existing event listeners to prevent duplicates
  tabsElement.querySelectorAll('[data-market]').forEach(btn => {
    btn.replaceWith(btn.cloneNode(true));
  });

  tabsElement.innerHTML = availableMarkets
    .map(
      (m) => `
      <button type="button" class="region-chip ${m.id === selectedMlbbMarket ? 'active' : ''}" data-market="${m.id}">
        ${marketLabel(m.id)}
      </button>
    `
    )
    .join('');

  if (availableMarkets.length > 0) {
    tabsElement.classList.remove('hidden');
  } else {
    tabsElement.classList.add('hidden');
  }

  tabsElement.querySelectorAll('[data-market]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedMlbbMarket = btn.dataset.market;
      localStorage.setItem('byzen_mlbb_market', selectedMlbbMarket);
      renderProducts('mlbb');
    });
  });
}

function getProductsForCategory(categoryId) {
  if (categoryId === 'mlbb') {
    return allProducts.filter((p) => p.category === 'mlbb' && (p.market || 'global') === selectedMlbbMarket);
  }
  return allProducts.filter((p) => p.category === categoryId && (p.market || 'default') === 'default');
}

function renderProducts(categoryId) {
  const category = categories.find((item) => item.id === categoryId);
  const products = getProductsForCategory(categoryId);
  selectedCategory = categoryId;

  // Use game view elements
  const titleElement = document.getElementById('gameTitle');
  const hintElement = document.getElementById('gameHint');
  const productsElement = document.getElementById('gameProducts');
  const tabsElement = document.getElementById('gameMlbbMarketTabs');

  if (titleElement) titleElement.textContent = category?.title[lang]?.toUpperCase() || t('catalog').toUpperCase();
  if (hintElement) hintElement.textContent = `${products.length} ${t('package')}`;

  // game-currency ichidagi ikonka yonida valyuta nomini ko'rsatish (bo'sh/yolg'iz qolmasligi uchun)
  const currencyElement = document.querySelector('.game-currency');
  if (currencyElement) {
    const currencyNames = {
      mlbb: 'Diamond', pubg: 'UC', freefire: 'Diamond', deltaforce: 'Credits',
      arenabreakout: 'Cash', standoff2: 'GO Coins', stars: 'Stars', premium: 'Premium'
    };
    const svg = currencyElement.querySelector('svg')?.outerHTML || '';
    currencyElement.innerHTML = `${svg}<span>${currencyNames[categoryId] || 'Valyuta'}</span>`;
  }

  homeCategories.classList.add('hidden');
  backToHome.classList.remove('hidden');
  if (categoryId === 'mlbb') renderMlbbMarketTabs();
  else if (tabsElement) tabsElement.classList.add('hidden');
  
  // Show ID check form when entering category
  renderTargetCheck(categoryId);
  const idCheckContainer = document.getElementById('idCheckContainer');
  if (idCheckContainer) {
    idCheckContainer.classList.remove('hidden');
    // Remove any warning styling
    idCheckContainer.style.borderColor = '';
    idCheckContainer.style.boxShadow = '';
  }

  // Update game icon based on category
  const gameIcon = document.querySelector('.game-icon');
  if (gameIcon && category) {
    gameIcon.innerHTML = getCategoryIcon(categoryId, category.image_url);
  }

  // Disable buy button initially
  if (buyButton) {
    buyButton.disabled = true;
    buyButton.textContent = 'Sotib olish';
  }

  // Mahsulot nomiga qarab mos ikonka tanlash (backend'da alohida maydon bo'lmasa ham ishlaydi)
  function productIcon(name = '') {
    const n = name.toLowerCase();
    if (n.includes('weekly') || n.includes('haftalik') || n.includes('card') || n.includes('karta') || n.includes('pass')) return '📇';
    if (n.includes('bundle') || n.includes('to\'plam') || n.includes('mega')) return '🎁';
    if (n.includes('skin') || n.includes('hero') || n.includes('qahramon')) return '🦸';
    if (n.includes('uc') || n.includes('cash') || n.includes('coin') || n.includes('credit')) return '🪙';
    if (n.includes('star') || n.includes('yulduz')) return '⭐';
    if (n.includes('premium')) return '👑';
    return '💎';
  }

  // Render products directly - no artificial delay
  if (productsElement) {
    productsElement.innerHTML =
      products
        .map(
          (product) => `
            <article class="product-card" data-order="${product.id}">
              ${product.is_popular ? `<span class="hit-badge">HIT</span>` : ''}
              <div class="product-icon">${productIcon(product.name)}</div>
              <strong>${product.name || 'Unknown Product'}</strong>
              <div class="product-bottom">
                <span>${money(product.price || 0, product.currency || 'UZS')}</span>
              </div>
            </article>
          `
        )
        .join('') || `<p class="empty">${t('catalogHint')}</p>`;
    productsElement.classList.remove('hidden');
  }
}

function getCategoryIcon(categoryId, imageUrl = null) {
  console.log('=== getCategoryIcon ===');
  console.log('Category ID:', categoryId);
  console.log('Image URL:', imageUrl);

  // Ba'zi kategoriyalar uchun rasm to'g'ridan-to'g'ri kodda belgilangan
  // (admin paneldagi image_url maydoniga bog'liq bo'lmasdan doim ishlaydi)
  const HARDCODED_CATEGORY_IMAGES = {
    pubg: '/uploads/pubg-mobile-icon.png',
    mlbb: '/uploads/mlbb-icon.png',
  };
  if (HARDCODED_CATEGORY_IMAGES[categoryId]) {
    return `<img src="${HARDCODED_CATEGORY_IMAGES[categoryId]}" alt="${categoryId}" class="category-icon-img" />`;
  }

  // If image_url is provided, use proxy endpoint
  if (imageUrl) {
    const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(imageUrl)}`;
    console.log('Using proxy URL:', proxyUrl);
    return `<img src="${proxyUrl}" alt="${categoryId}" class="category-icon-img" />`;
  }

  console.log('No image URL, using fallback SVG');
  // Fallback to SVG icons
  const icons = {
    mlbb: `<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path>
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path>
      <path d="M4 22h16"></path>
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path>
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path>
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path>
    </svg>`,
    freefire: `<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 2L9.19 8.63L2 9.24L7.46 13.11L5.82 20L12 16.18L18.18 20L16.54 13.11L22 9.24L14.81 8.63L12 2Z"></path>
    </svg>`,
    deltaforce: `<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="12" r="10"></circle>
      <circle cx="12" cy="12" r="3"></circle>
      <path d="M12 2v4"></path>
      <path d="M12 18v4"></path>
      <path d="M2 12h4"></path>
      <path d="M18 12h4"></path>
    </svg>`,
    arenabreakout: `<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path>
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path>
      <path d="M4 22h16"></path>
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path>
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path>
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path>
      <path d="M12 2v4"></path>
      <path d="M12 18v4"></path>
    </svg>`,
    stars: `<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 2L9.19 8.63L2 9.24L7.46 13.11L5.82 20L12 16.18L18.18 20L16.54 13.11L22 9.24L14.81 8.63L12 2Z"></path>
    </svg>`,
    premium: `<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 2L9.19 8.63L2 9.24L7.46 13.11L5.82 20L12 16.18L18.18 20L16.54 13.11L22 9.24L14.81 8.63L12 2Z"></path>
    </svg>`,
    standoff2: `<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 2L9.19 8.63L2 9.24L7.46 13.11L5.82 20L12 16.18L18.18 20L16.54 13.11L22 9.24L14.81 8.63L12 2Z"></path>
    </svg>`
  };
  return icons[categoryId] || icons.mlbb;
}

function showCatalogCategories() {
  selectedCategory = null;
  catalogTitle.textContent = t('catalog');
  catalogHint.textContent = t('catalogHint');
  catalogProducts.classList.add('hidden');
  catalogTargetCheckPanel.classList.add('hidden');
  catalogMlbbMarketTabs.classList.add('hidden');
  catalogVerifiedPlayerCard.classList.add('hidden');
  backToCategories.classList.add('hidden');
  homeCategories.classList.remove('hidden');
}

function renderTargetCheck(categoryId) {
  const category = categories.find((item) => item.id === categoryId);
  const container = document.getElementById('idCheckContainer');

  // Telegram Stars and Premium: Username check
  const telegramCategories = ['stars', 'premium'];

  if (telegramCategories.includes(categoryId)) {
    container.classList.remove('hidden');
    const checked = checkedTargets[categoryId];
    let formHTML = '';

    if (checked) {
      const telegramUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
      const userPhoto = telegramUser?.photo_url || '';
      const userName = telegramUser?.first_name && telegramUser?.last_name
        ? `${telegramUser.first_name} ${telegramUser.last_name}`
        : telegramUser?.first_name || telegramUser?.last_name || 'Telegram User';

      formHTML = `
        <article class="verified-card telegram-verified">
          <div class="verified-icon">✓</div>
          <div class="verified-body">
            <div class="telegram-profile">
              ${userPhoto ? `<img src="${userPhoto}" alt="Profile" class="telegram-avatar" />` : ''}
              <div class="telegram-info">
                <strong>${userName}</strong>
                <p>@${checked.target?.telegramUsername || ''}</p>
              </div>
            </div>
          </div>
          <button type="button" id="gameChangePlayerId" class="text-button">O'zgartirish</button>
        </article>
      `;
    } else {
      formHTML = `
        <div class="form-group">
          <label class="form-label">TELEGRAM USERNAME</label>
          <div class="input-wrapper">
            <input id="gameCheckTelegramUsername" class="form-input" placeholder="@username" autocomplete="off" />
            <svg class="input-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <path d="M12 16v-4"></path>
              <path d="M12 8h.01"></path>
            </svg>
            <button id="gameCheckTarget" class="check-button" type="button">
              Tekshirish
            </button>
          </div>
        </div>
        <div id="gameCheckResult" class="check-result"></div>
      `;
    }

    container.innerHTML = formHTML;

    // Re-attach event listeners for Telegram categories
    const checkBtn = document.getElementById('gameCheckTarget');
    if (checkBtn) {
      checkBtn.addEventListener('click', handleCheckTarget);
    }

    const changeBtn = document.getElementById('gameChangePlayerId');
    if (changeBtn) {
      changeBtn.addEventListener('click', () => {
        if (!selectedCategory) return;
        delete checkedTargets[selectedCategory];
        renderTargetCheck(selectedCategory);
      });
    }

    return;
  }

  container.classList.remove('hidden');

  const checked = checkedTargets[categoryId];
  let formHTML = '';

  // Mobile Legends: Player ID + Server ID
  if (categoryId === 'mlbb') {
    if (checked) {
      const selectedServer = checked.server || 'uz';

      formHTML = `
        <article class="verified-card">
          <div class="verified-icon">✓</div>
          <div class="verified-body">
            <strong>${checked.displayName || checked.nickname || '—'}</strong>
            <p>ID: ${checked.target?.playerId || ''} | Server: ${selectedServer.toUpperCase()}</p>
          </div>
          <button type="button" id="gameChangePlayerId" class="text-button">O'zgartirish</button>
        </article>
      `;
    } else {
      formHTML = `
        <div class="form-group">
          <label class="form-label">O'YINCHI ID</label>
          <div class="input-wrapper">
            <input id="gameCheckPlayerId" class="form-input" placeholder="O'yinchi ID kiriting" autocomplete="off" />
            <svg class="input-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <path d="M12 16v-4"></path>
              <path d="M12 8h.01"></path>
            </svg>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">SERVER ID</label>
          <div class="input-wrapper">
            <input id="gameCheckServerId" class="form-input" placeholder="Server ID kiriting" autocomplete="off" />
            <button id="gameCheckTarget" class="check-button" type="button">
              Tekshirish
            </button>
          </div>
        </div>
        <div id="gameCheckResult" class="check-result"></div>
      `;
    }
  }
  // PUBG Mobile: Only Player ID
  else if (categoryId === 'pubg') {
    if (checked) {
      formHTML = `
        <article class="verified-card">
          <div class="verified-icon">✓</div>
          <div class="verified-body">
            <strong>${checked.displayName || checked.nickname || '—'}</strong>
            <p>${checked.target?.playerId || ''}</p>
          </div>
          <button type="button" id="gameChangePlayerId" class="text-button">O'zgartirish</button>
        </article>
      `;
    } else {
      formHTML = `
        <div class="form-group">
          <label class="form-label">O'YINCHI ID</label>
          <div class="input-wrapper">
            <input id="gameCheckPlayerId" class="form-input" placeholder="O'yinchi ID kiriting" autocomplete="off" />
            <svg class="input-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <path d="M12 16v-4"></path>
              <path d="M12 8h.01"></path>
            </svg>
            <button id="gameCheckTarget" class="check-button" type="button">
              Tekshirish
            </button>
          </div>
        </div>
        <div id="gameCheckResult" class="check-result"></div>
      `;
    }
  }
  // Arena Breakout: Only Player ID
  else if (categoryId === 'arenabreakout') {
    if (checked) {
      formHTML = `
        <article class="verified-card">
          <div class="verified-icon">✓</div>
          <div class="verified-body">
            <strong>${checked.displayName || checked.nickname || '—'}</strong>
            <p>${checked.target?.playerId || ''}</p>
          </div>
          <button type="button" id="gameChangePlayerId" class="text-button">O'zgartirish</button>
        </article>
      `;
    } else {
      formHTML = `
        <div class="form-group">
          <label class="form-label">O'YINCHI ID</label>
          <div class="input-wrapper">
            <input id="gameCheckPlayerId" class="form-input" placeholder="O'yinchi ID kiriting" autocomplete="off" />
            <svg class="input-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <path d="M12 16v-4"></path>
              <path d="M12 8h.01"></path>
            </svg>
            <button id="gameCheckTarget" class="check-button" type="button">
              Tekshirish
            </button>
          </div>
        </div>
        <div id="gameCheckResult" class="check-result"></div>
      `;
    }
  }
  // Delta Force: Only Player ID
  else if (categoryId === 'deltaforce') {
    if (checked) {
      formHTML = `
        <article class="verified-card">
          <div class="verified-icon">✓</div>
          <div class="verified-body">
            <strong>${checked.displayName || checked.nickname || '—'}</strong>
            <p>${checked.target?.playerId || ''}</p>
          </div>
          <button type="button" id="gameChangePlayerId" class="text-button">O'zgartirish</button>
        </article>
      `;
    } else {
      formHTML = `
        <div class="form-group">
          <label class="form-label">O'YINCHI ID</label>
          <div class="input-wrapper">
            <input id="gameCheckPlayerId" class="form-input" placeholder="O'yinchi ID kiriting" autocomplete="off" />
            <svg class="input-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <path d="M12 16v-4"></path>
              <path d="M12 8h.01"></path>
            </svg>
            <button id="gameCheckTarget" class="check-button" type="button">
              Tekshirish
            </button>
          </div>
        </div>
        <div id="gameCheckResult" class="check-result"></div>
      `;
    }
  }
  // Standoff 2: Only Player ID
  else if (categoryId === 'standoff2') {
    if (checked) {
      formHTML = `
        <article class="verified-card">
          <div class="verified-icon">✓</div>
          <div class="verified-body">
            <strong>${checked.displayName || checked.nickname || '—'}</strong>
            <p>${checked.target?.playerId || ''}</p>
          </div>
          <button type="button" id="gameChangePlayerId" class="text-button">O'zgartirish</button>
        </article>
      `;
    } else {
      formHTML = `
        <div class="form-group">
          <label class="form-label">O'YINCHI ID</label>
          <div class="input-wrapper">
            <input id="gameCheckPlayerId" class="form-input" placeholder="O'yinchi ID kiriting" autocomplete="off" />
            <svg class="input-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <path d="M12 16v-4"></path>
              <path d="M12 8h.01"></path>
            </svg>
            <button id="gameCheckTarget" class="check-button" type="button">
              Tekshirish
            </button>
          </div>
        </div>
        <div id="gameCheckResult" class="check-result"></div>
      `;
    }
  }
  // Free Fire: Only Player UID
  else if (categoryId === 'freefire') {
    if (checked) {
      formHTML = `
        <article class="verified-card">
          <div class="verified-icon">✓</div>
          <div class="verified-body">
            <strong>${checked.displayName || checked.nickname || '—'}</strong>
            <p>${checked.target?.playerId || ''}</p>
          </div>
          <button type="button" id="gameChangePlayerId" class="text-button">O'zgartirish</button>
        </article>
      `;
    } else {
      formHTML = `
        <div class="form-group">
          <label class="form-label">O'YINCHI UID</label>
          <div class="input-wrapper">
            <input id="gameCheckPlayerId" class="form-input" placeholder="O'yinchi UID kiriting" autocomplete="off" />
            <svg class="input-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <path d="M12 16v-4"></path>
              <path d="M12 8h.01"></path>
            </svg>
            <button id="gameCheckTarget" class="check-button" type="button">
              Tekshirish
            </button>
          </div>
        </div>
        <div id="gameCheckResult" class="check-result"></div>
      `;
    }
  }

  container.innerHTML = formHTML;

  // Re-attach event listeners
  const checkBtn = document.getElementById('gameCheckTarget');
  if (checkBtn) {
    checkBtn.addEventListener('click', handleCheckTarget);
  }

  const changeBtn = document.getElementById('gameChangePlayerId');
  if (changeBtn) {
    changeBtn.addEventListener('click', () => {
      if (!selectedCategory) return;
      delete checkedTargets[selectedCategory];
      renderTargetCheck(selectedCategory);
    });
  }
}

function formatCheckedResult(checked, categoryId) {
  const label = checked.displayName || checked.nickname || 'Unknown';
  const target = checked.target || {};

  if (['stars', 'premium'].includes(categoryId)) {
    return `${t('nickname')}: ${label}`;
  }

  const id = target.playerId || '';
  const server = target.serverId || '';
  const idLine = server ? `${id} - ${server}` : id;
  return idLine ? `${t('nickname')}: ${label}\n${idLine}` : `${t('nickname')}: ${label}`;
}

async function handleCheckTarget() {
  if (!selectedCategory) return;

  const telegramCategories = ['stars', 'premium'];
  const isTelegramCategory = telegramCategories.includes(selectedCategory);

  const playerIdInput = document.getElementById('gameCheckPlayerId');
  const serverIdInput = document.getElementById('gameCheckServerId');
  const telegramUsernameInput = document.getElementById('gameCheckTelegramUsername');
  const checkBtn = document.getElementById('gameCheckTarget');
  const resultDiv = document.getElementById('gameCheckResult');

  if (!checkBtn) return;

  let playerId = '';
  let serverId = '';
  let telegramUsername = '';

  if (isTelegramCategory) {
    telegramUsername = telegramUsernameInput?.value.trim() || '';
    if (!telegramUsername) {
      resultDiv.textContent = 'Username kiritishingiz shart';
      resultDiv.className = 'check-result error';
      return;
    }
  } else {
    if (!playerIdInput) return;
    playerId = playerIdInput.value.trim();
    serverId = serverIdInput?.value.trim() || '';
    if (!playerId) {
      resultDiv.textContent = 'ID kiritishingiz shart';
      resultDiv.className = 'check-result error';
      return;
    }
  }

  // Show loading state
  checkBtn.disabled = true;
  checkBtn.textContent = 'Tekshirilmoqda...';
  checkBtn.classList.add('loading');
  resultDiv.textContent = '';
  resultDiv.className = 'check-result';

  // Remove any warning styling from container
  const idCheckContainer = document.getElementById('idCheckContainer');
  if (idCheckContainer) {
    idCheckContainer.style.borderColor = '';
    idCheckContainer.style.boxShadow = '';
  }

  try {
    // Call API based on game type
    const endpoint = '/check-target';
    const body = { category: selectedCategory, target: {} };
    if (isTelegramCategory) {
      body.target.telegramUsername = telegramUsername;
    } else {
      body.target.playerId = playerId;
      if (serverId) body.target.serverId = serverId;
    }

    const response = await api(endpoint, {
      method: 'POST',
      body: JSON.stringify(body)
    });

    // Success
    checkedTargets[selectedCategory] = {
      target: isTelegramCategory ? { telegramUsername } : { playerId, serverId },
      displayName: response.displayName || response.nickname || response.name || response.username || 'Unknown',
      nickname: response.nickname || response.name || response.username || 'Unknown',
      server: response.region || serverId || 'uz' // Use region from API response
    };

    // Auto-select market based on server for MLBB
    if (selectedCategory === 'mlbb' && response.region) {
      const regionCode = String(response.region).trim().toUpperCase();
      selectedMlbbMarket = regionToMlbbMarket(regionCode);
      localStorage.setItem('byzen_mlbb_market', selectedMlbbMarket);
    }

    // Remove red warning styling
    const idCheckContainer = document.getElementById('idCheckContainer');
    if (idCheckContainer) {
      idCheckContainer.style.borderColor = '';
      idCheckContainer.style.boxShadow = '';
    }

    renderTargetCheck(selectedCategory);
    renderMlbbMarketTabs(); // Refresh market tabs to show only matching market
  } catch (error) {
    // Error
    resultDiv.textContent = error.message || 'Xatolik yuz berdi';
    resultDiv.className = 'check-result error';
    checkBtn.disabled = false;
    checkBtn.textContent = 'Tekshirish';
    checkBtn.classList.remove('loading');
  }
}

/**
 * Load and display orders with filtering based on selected tab
 * @returns {Promise<void>}
 */
async function loadOrders() {
  try {
    const orders = await api('/me/orders');
    
    // Filter orders based on selected tab
    let filteredOrders = orders;
    if (currentHistoryFilter === 'payments') {
      filteredOrders = orders.filter(order => order.type === 'payment');
    } else if (currentHistoryFilter === 'topups') {
      filteredOrders = orders.filter(order => order.type === 'topup');
    } else if (currentHistoryFilter === 'rejected') {
      filteredOrders = orders.filter(order => order.status === 'rejected' || order.status === 'failed');
    } else if (currentHistoryFilter === 'completed') {
      filteredOrders = orders.filter(order => order.status === 'completed' || order.status === 'success');
    } else if (currentHistoryFilter === 'pending') {
      filteredOrders = orders.filter(order => order.status === 'pending');
    } else if (currentHistoryFilter === 'bonuses') {
      filteredOrders = orders.filter(order => order.type === 'bonus');
    }
    
    ordersEl.innerHTML =
      filteredOrders
        .map(
          (order) => `
            <article class="history-row">
              <div>
                <strong>${order.product_name || order.type}</strong>
                <p>${order.public_id || order.id} · ${money(order.amount, order.currency)}</p>
              </div>
              <span class="status ${order.status}">${order.status}</span>
            </article>
          `
        )
        .join('') || `<p class="empty">${t('noOrders')}</p>`;
  } catch {
    ordersEl.innerHTML = `<p class="empty">${t('telegramOnly')}</p>`;
  }
}

/**
 * Start order status tracking for pending orders
 * @returns {void}
 */
let orderTrackingInterval = null;

function startOrderTracking() {
  // Clear existing interval
  if (orderTrackingInterval) {
    clearInterval(orderTrackingInterval);
  }
  
  // Poll every 10 seconds for order status updates
  orderTrackingInterval = setInterval(async () => {
    try {
      const orders = await api('/me/orders');
      const pendingOrders = orders.filter(order => order.status === 'pending' || order.status === 'processing');
      
      if (pendingOrders.length > 0) {
        // Reload orders if there are pending orders
        await loadOrders();
      }
    } catch (error) {
      console.error('Order tracking error:', error);
    }
  }, 10000); // 10 seconds
}

/**
 * Stop order status tracking
 * @returns {void}
 */
function stopOrderTracking() {
  if (orderTrackingInterval) {
    clearInterval(orderTrackingInterval);
    orderTrackingInterval = null;
  }
}

/**
 * Apply theme to document
 * @param {string} themeName - 'dark' or 'light'
 * @returns {void}
 */
function applyTheme(themeName) {
  document.documentElement.setAttribute('data-theme', themeName);
  theme = themeName;
}

/**
 * Save theme to backend
 * @param {string} themeName - 'dark' or 'light'
 * @returns {Promise<void>}
 */
async function saveThemeToBackend(themeName) {
  try {
    await api('/me/theme', {
      method: 'PUT',
      body: JSON.stringify({ theme: themeName })
    });
  } catch (error) {
    console.error('Failed to save theme to backend:', error);
  }
}

/**
 * Toggle theme between dark and light
 * @returns {Promise<void>}
 */
async function toggleTheme() {
  const newTheme = theme === 'dark' ? 'light' : 'dark';
  applyTheme(newTheme);
  await saveThemeToBackend(newTheme);
}

/**
 * Initialize theme on app load
 * @returns {Promise<void>}
 */
async function initTheme() {
  // First apply from localStorage (fallback)
  const localTheme = localStorage.getItem('byzen_theme') || 'dark';
  applyTheme(localTheme);
  
  // Then load from backend and apply
  try {
    const data = await api('/me');
    if (data.theme) {
      applyTheme(data.theme);
    }
  } catch (error) {
    console.error('Failed to load theme from backend:', error);
  }
}

/**
 * Load user profile data
 * @returns {Promise<void>}
 */
async function loadMe() {
  try {
    const data = await api('/me');
    me = data.user;
    isAdmin = data.isAdmin;
  } catch (error) {
    console.error('Failed to load user data:', error);
    me = null;
    isAdmin = false;
  }
  renderProfile();
}

/**
 * Load all products from API
 * @returns {Promise<void>}
 */
async function loadProducts() {
  try {
    allProducts = await fetch('/api/products').then((r) => r.json());
    console.log('loadProducts: loaded', allProducts.length, 'products');
    if (selectedCategory) renderProducts(selectedCategory);
  } catch (error) {
    console.error('Failed to load products:', error);
    allProducts = [];
  }
}

/**
 * Load balance transactions
 * @returns {Promise<void>}
 */
async function loadBalanceTransactions() {
  try {
    const transactions = await api('/me/transactions');
    balanceTransactions.innerHTML =
      transactions
        .map(
          (tx) => `
            <article class="history-row">
              <div>
                <strong>${tx.type}</strong>
                <p>${tx.reference || tx.id} · ${money(tx.amount, tx.currency)}</p>
              </div>
              <span class="status ${tx.status}">${tx.status}</span>
            </article>
          `
        )
        .join('') || `<p class="empty">Hali tranzaksiyalar yo'q.</p>`;
  } catch (error) {
    console.error('Failed to load balance transactions:', error);
    balanceTransactions.innerHTML = `<p class="empty">Telegram ichida oching</p>`;
  }
}

/**
 * Render balance view
 * @returns {void}
 */
function renderBalance() {
  balanceAmount.textContent = Number(me?.balance || 0).toLocaleString('en-US');
  loadBalanceTransactions();
}

/**
 * Load products with server-specific pricing
 * @param {string} category - Product category
 * @param {string} market - Market identifier
 * @param {string} serverId - Server ID for pricing
 * @returns {Promise<Array>} Products with server-specific pricing
 */
async function loadProductsWithServer(category, market, serverId) {
  const url = new URL('/api/products', window.location.origin);
  if (category) url.searchParams.append('category', category);
  if (market) url.searchParams.append('market', market);
  if (serverId) url.searchParams.append('serverId', serverId);
  
  const response = await fetch(url);
  return response.json();
}

/**
 * Load MLBB markets configuration
 * @returns {Promise<void>}
 */
async function loadMlbbMarkets() {
  try {
    mlbbMarkets = await fetch('/api/mlbb/markets').then((r) => r.json());
  } catch (error) {
    console.error('Failed to load MLBB markets:', error);
    mlbbMarkets = [];
  }
}

/**
 * Render user profile information
 * @returns {void}
 */
function renderProfile() {
  $('#profileTelegramId').textContent = me?.telegram_id || '-';
  const profileReferral = $('#profileReferral');
  if (profileReferral) {
    profileReferral.textContent = me?.referral_code || '-';
  }
  $('#adminPanelCard').classList.toggle('hidden', !isAdmin);

  // Update new profile fields
  const firstName = me?.first_name || '';
  const lastName = me?.last_name || '';
  const username = me?.username || '';

  // Display name: show first name + last name as they are
  const displayName = (firstName && lastName) ? `${firstName} ${lastName}` : (firstName || lastName || username || 'Foydalanuvchi');

  // Username: use actual username or generate one
  const displayUsername = username || `user_${me?.telegram_id || 'unknown'}`;

  $('#profileDisplayName').textContent = displayName;
  $('#profileUsername').textContent = `@${displayUsername}`;
  $('#homeDisplayName').textContent = displayName;
  $('#homeUsername').textContent = `@${displayUsername}`;

  // Update new profile fields
  $('#profileReferralCode').textContent = me?.referral_code || '-';
  $('#profileJoinedDate').textContent = me?.created_at ? new Date(me.created_at).toLocaleDateString('uz-UZ') : '-';

  $('#homeBalance').textContent = Number(me?.balance || 0).toLocaleString('en-US');

  // Set profile photo from Telegram
  const profilePhoto = $('#profilePhoto');
  const avatarPlaceholder = $('.avatar-placeholder');
  
  if (tg?.initDataUnsafe?.user?.photo_url) {
    profilePhoto.src = tg.initDataUnsafe.user.photo_url;
    profilePhoto.style.display = 'block';
    avatarPlaceholder.style.display = 'none';
  } else {
    profilePhoto.style.display = 'none';
    avatarPlaceholder.style.display = 'grid';
  }
  
  // Update home page profile fields
  $('#homeDisplayName').textContent = displayName;
  $('#homeUsername').textContent = me?.username ? `@${me.username}` : '@-';
  
  // Set home profile photo from Telegram
  const homeProfilePhoto = $('#homeProfilePhoto');
  const homeAvatarPlaceholder = $('#homeView .home-avatar-placeholder');
  
  if (tg?.initDataUnsafe?.user?.photo_url) {
    homeProfilePhoto.src = tg.initDataUnsafe.user.photo_url;
    homeProfilePhoto.style.display = 'block';
    homeAvatarPlaceholder.style.display = 'none';
  } else {
    homeProfilePhoto.style.display = 'none';
    homeAvatarPlaceholder.style.display = 'grid';
  }
}

function openOrder(productId) {
  selectedProduct = allProducts.find((product) => String(product.id) === String(productId));
  if (!selectedProduct) return;
  const checked = checkedTargets[selectedProduct.category];
  if (!checked) {
    alert(t('checkFirst'));
    return;
  }

  const fields = parseFields(selectedProduct);
  const needsServer = fields.includes('serverId');
  const isTelegram = fields.includes('telegramUsername');

  dialogTitle.textContent = selectedProduct.name;
  dialogSubtitle.textContent = money(selectedProduct.price, selectedProduct.currency);
  playerLabel.textContent = isTelegram ? t('telegramUsername') : t('playerId');
  playerId.placeholder = isTelegram ? '@username' : '123456789';
  serverField.classList.toggle('hidden', !needsServer);
  playerId.value = checked.target.telegramUsername || checked.target.playerId || '';
  serverId.value = checked.target.serverId || '';
  orderDialog.showModal();

  // Enable and update buy button
  if (buyButton) {
    buyButton.disabled = false;
    buyButton.textContent = `${t('buy')} - ${money(selectedProduct.price, selectedProduct.currency)}`;
  }
}

document.addEventListener('click', async (event) => {
  const viewButton = event.target.closest('[data-view]');
  if (viewButton) {
    setView(viewButton.dataset.view);
    return;
  }

  const categoryButton = event.target.closest('[data-category]');
  if (categoryButton) {
    const categoryId = categoryButton.dataset.category;
    selectedCategory = categoryId;
    // Navigate to game view with ID check
    setView('game');
    // Hide bottom navigation
    const bottomNav = document.querySelector('.bottom-nav');
    if (bottomNav) {
      bottomNav.classList.add('hidden');
    }
    // Show ID check first, products will appear after validation
    renderProducts(categoryId);
    return;
  }

  const productCard = event.target.closest('.product-card');
  if (productCard) {
    const productId = productCard.dataset.order;
    if (productId) {
      // Select product
      selectedProduct = allProducts.find((product) => String(product.id) === String(productId));
      if (selectedProduct) {
        // Update card selection visual
        document.querySelectorAll('.product-card').forEach(card => {
          card.classList.remove('selected');
          card.style.borderColor = 'var(--border-primary)';
        });
        productCard.classList.add('selected');
        productCard.style.borderColor = 'var(--accent-primary)';
        
        // Re-render ID check form to clear any errors
        if (selectedCategory) {
          renderTargetCheck(selectedCategory);
        }
        
        // Remove any warning styling from container
        const idCheckContainer = document.getElementById('idCheckContainer');
        if (idCheckContainer) {
          idCheckContainer.style.borderColor = '';
          idCheckContainer.style.boxShadow = '';
        }
        
        // Enable and update buy button
        if (buyButton) {
          buyButton.disabled = false;
          buyButton.textContent = `${t('buy')} - ${money(selectedProduct.price, selectedProduct.currency)}`;
        }
      }
    }
  }
});

if (backToHome) backToHome.addEventListener('click', () => {
  selectedCategory = null;
  // Show bottom navigation
  const bottomNav = document.querySelector('.bottom-nav');
  if (bottomNav) {
    bottomNav.classList.remove('hidden');
  }
  // Show home categories
  if (homeCategories) {
    homeCategories.classList.remove('hidden');
  }
  setView('home');
});

// History tab functionality
document.querySelectorAll('.history-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.history-tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    currentHistoryFilter = tab.dataset.historyFilter;
    loadOrders();
  });
});

$('#confirmOrder').addEventListener('click', async (event) => {
  event.preventDefault();
  const checked = checkedTargets[selectedProduct.category];
  try {
    await api('/orders', {
      method: 'POST',
      body: JSON.stringify({
        productId: selectedProduct.id,
        target: checked?.target || {
          playerId: playerId.value.trim(),
          telegramUsername: playerId.value.trim(),
          serverId: serverId.value.trim()
        },
        market: selectedProduct.category === 'mlbb' ? selectedMlbbMarket : undefined,
        region: checked?.region
      })
    });
    orderDialog.close();
    
    // Show success overlay
    const successOverlay = document.getElementById('successOverlay');
    if (successOverlay) {
      document.getElementById('successOrderId').textContent = 'Order #' + Date.now().toString().slice(-6);
      document.getElementById('successProduct').textContent = selectedProduct.name;
      document.getElementById('successPrice').textContent = money(selectedProduct.price, selectedProduct.currency);
      successOverlay.style.display = 'flex';
    }
    
    await Promise.all([loadMe(), loadOrders()]);
  } catch (error) {
    // Show error overlay
    const errorOverlay = document.getElementById('errorOverlay');
    if (errorOverlay) {
      document.getElementById('errorMessage').textContent = error.message || 'Noma\'lum xatolik yuz berdi';
      document.getElementById('errorCode').textContent = error.code || 'ERROR';
      document.getElementById('errorCode').style.display = 'inline-block';
      errorOverlay.style.display = 'flex';
    }
  }
});

// Old check target listener removed - now handled dynamically in renderTargetCheck via handleCheckTarget


  // Buy button event listener
  if (buyButton) {
    buyButton.addEventListener('click', () => {
      if (selectedProduct) {
        // Check if ID is already verified
        const checked = checkedTargets[selectedProduct.category];
        if (!checked) {
          // Render ID check form first
          renderTargetCheck(selectedProduct.category);

          // Show ID check panel with warning
          const idCheckContainer = document.getElementById('idCheckContainer');
          if (idCheckContainer) {
            idCheckContainer.classList.remove('hidden');
            // Add red warning style
            idCheckContainer.style.borderColor = 'rgba(239, 68, 68, 0.5)';
            idCheckContainer.style.boxShadow = '0 0 0 2px rgba(239, 68, 68, 0.3)';

            // Scroll to ID check
            idCheckContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });

            // Focus on input
            const playerIdInput = document.getElementById('gameCheckPlayerId');
            if (playerIdInput) {
              playerIdInput.focus();
            }
          }
          return;
        }

        // Show confirmation dialog
        const confirmDialog = document.getElementById('confirmPurchaseDialog');
        const confirmDetails = document.getElementById('confirmPurchaseDetails');
        if (confirmDialog && confirmDetails) {
          confirmDetails.textContent = `${selectedProduct.name} - ${money(selectedProduct.price, selectedProduct.currency)}`;
          confirmDialog.showModal();
        }
      }
    });
  }

  // Confirm purchase button event listener
  const confirmPurchaseBtn = document.getElementById('confirmPurchaseBtn');
  if (confirmPurchaseBtn) {
    confirmPurchaseBtn.addEventListener('click', async () => {
      if (selectedProduct && selectedProduct.id) {
        const checked = checkedTargets[selectedProduct.category];
        if (!checked) {
          alert(t('checkFirst'));
          return;
        }

        try {
          const fields = parseFields(selectedProduct);
          const body = {
            productId: selectedProduct.id,
            fields: {}
          };

          if (fields.includes('playerId')) {
            body.fields.playerId = checked.target.playerId;
          }
          if (fields.includes('serverId')) {
            body.fields.serverId = checked.target.serverId;
          }
          if (fields.includes('telegramUsername')) {
            body.fields.telegramUsername = checked.target.telegramUsername;
          }

          const response = await api('/orders', {
            method: 'POST',
            body: JSON.stringify(body)
          });

          // Show success with order details
          const successOverlay = document.getElementById('successOverlay');
          const successOrderId = document.getElementById('successOrderId');
          const successProduct = document.getElementById('successProduct');
          const successPrice = document.getElementById('successPrice');

          if (successOverlay && successOrderId && successProduct && successPrice) {
            successOrderId.textContent = response.order?.id || '—';
            successProduct.textContent = selectedProduct.name;
            successPrice.textContent = money(selectedProduct.price, selectedProduct.currency);
            successOverlay.style.display = 'flex';
          }

          // Reset selection
          selectedProduct = null;
          if (buyButton) {
            buyButton.disabled = true;
            buyButton.textContent = 'Sotib olish';
          }

          // Load orders
          loadOrders();
        } catch (error) {
          alert(error.message || 'Xatolik yuz berdi');
        }
      }
    });
  }

// Success overlay close button
const successCloseButton = document.getElementById('successCloseButton');
if (successCloseButton) {
  successCloseButton.addEventListener('click', () => {
    const successOverlay = document.getElementById('successOverlay');
    if (successOverlay) {
      successOverlay.style.display = 'none';
    }
    // Reset selection
    selectedProduct = null;
    if (buyButton) {
      buyButton.disabled = true;
      buyButton.textContent = 'Sotib olish';
    }
    // Go back to home
    if (backToHome) {
      backToHome.click();
    }
  });
}

// Error overlay buttons
const errorRetryButton = document.getElementById('errorRetryButton');
if (errorRetryButton) {
  errorRetryButton.addEventListener('click', () => {
    const errorOverlay = document.getElementById('errorOverlay');
    if (errorOverlay) {
      errorOverlay.style.display = 'none';
    }
  });
}

const errorCloseButton = document.getElementById('errorCloseButton');
if (errorCloseButton) {
  errorCloseButton.addEventListener('click', () => {
    const errorOverlay = document.getElementById('errorOverlay');
    if (errorOverlay) {
      errorOverlay.style.display = 'none';
    }
  });
}


  $('#redeemPromo').addEventListener('click', async (event) => {
    event.preventDefault();
    try {
      await api('/promos/redeem', {
        method: 'POST',
        body: JSON.stringify({ code: promoCode.value.trim() })
      });
      promoDialog.close();
      await loadMe();
      alert(t('promoRedeemed'));
    } catch (error) {
      alert(error.message);
    }
  });

  $('#adminOpen').addEventListener('click', () => {
    if (adminPanel) adminPanel.open();
  });

  $('#themeToggle').addEventListener('click', () => {
    toggleTheme();
  });

  // Home page action buttons
  $('#homeDepositOpen').addEventListener('click', () => {
    console.log('Deposit button clicked - opening payment method dialog');
    const paymentMethodDialog = document.getElementById('paymentMethodDialog');
    if (paymentMethodDialog) {
      paymentMethodDialog.showModal();
    }
  });

  // Payment method selection
  const paymentMethodCards = document.querySelectorAll('.payment-method-card');
  console.log('Payment method cards found:', paymentMethodCards.length);
  
  paymentMethodCards.forEach(card => {
    card.addEventListener('click', () => {
      const method = card.dataset.method;
      console.log('Payment method card clicked:', method);
      const paymentMethodDialog = document.getElementById('paymentMethodDialog');
      
      if (method === 'manual') {
        console.log('Opening manual payment page');
        paymentMethodDialog.close();
        // Navigate to manual payment view
        setView('manualPayment');
        // Initialize manual payment
        initManualPayment();
      } else if (method === 'auto') {
        // Auto payment - coming soon
        showToast('Auto to\'lov tez orada qo\'shiladi', 'info');
        paymentMethodDialog.close();
      }
    });
  });


  // Copy card number functionality with haptic feedback
  document.querySelectorAll('.copy-button').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const cardNumber = btn.dataset.card;
      if (cardNumber) {
        try {
          await navigator.clipboard.writeText(cardNumber.replace(/\s/g, ''));
          
          // Telegram haptic feedback
          if (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.HapticFeedback) {
            window.Telegram.WebApp.HapticFeedback.notificationOccurred('success');
          }
          
          showToast('Card number copied', 'success');
          
          // Button animation
          btn.style.transform = 'scale(1.2)';
          setTimeout(() => {
            btn.style.transform = '';
          }, 200);
        } catch (err) {
          console.error('Failed to copy:', err);
          showToast('Copy failed', 'error');
        }
      }
    });
  });

  // Balance page deposit button
  if (balanceDepositOpen) {
    balanceDepositOpen.addEventListener('click', () => {
      console.log('Balance deposit button clicked - opening payment method dialog');
      const paymentMethodDialog = document.getElementById('paymentMethodDialog');
      if (paymentMethodDialog) {
        paymentMethodDialog.showModal();
      }
    });
  }

  // Referral screen functionality
  async function loadReferralScreen() {
    const referralScreen = $('#referralScreen');
    referralScreen.classList.remove('hidden');
    
    try {
      // Generate referral code if user doesn't have one
      const codeResponse = await api('/referrals/generate', { method: 'POST' });
      if (codeResponse.code) {
        $('#referralCodeDisplay').textContent = codeResponse.code;
      }
      
      // Load referral stats
      const statsResponse = await api('/referrals/stats');
      $('#referralCount').textContent = statsResponse.totalReferrals || 0;
      $('#referralBonus').textContent = Number(statsResponse.totalBonus || 0).toLocaleString();
      
      // Load referral history
      const historyList = $('#referralHistoryList');
      if (statsResponse.recentReferrals && statsResponse.recentReferrals.length > 0) {
        historyList.innerHTML = statsResponse.recentReferrals.map(ref => `
          <div class="referral-history-item">
            <div>
              <span class="username">${ref.username || ref.telegram_id || 'Noma\'lum'}</span>
              <span class="date">${new Date(ref.created_at).toLocaleDateString('uz-UZ')}</span>
            </div>
            <span class="bonus">+${Number(ref.bonus_amount).toLocaleString()} so'm</span>
          </div>
        `).join('');
      } else {
        historyList.innerHTML = `
          <div class="empty-state">
            <span class="empty-icon">👥</span>
            <p>Hali takliflar yo'q</p>
          </div>
        `;
      }
    } catch (error) {
      console.error('Failed to load referral data:', error);
      $('#referralCodeDisplay').textContent = 'Xatolik';
    }
  }

  // Copy referral code
  $('#copyReferralCodeBtn').addEventListener('click', async () => {
    const code = $('#referralCodeDisplay').textContent;
    if (code && code !== 'Yuklanmoqda...' && code !== 'Xatolik') {
      try {
        await navigator.clipboard.writeText(code);
        const btn = $('#copyReferralCodeBtn');
        btn.style.background = 'var(--success)';
        setTimeout(() => {
          btn.style.background = '';
        }, 1000);
      } catch (error) {
        console.error('Failed to copy:', error);
      }
    }
  });

  // Share referral code via Telegram
  $('#shareReferralBtn').addEventListener('click', async () => {
    const code = $('#referralCodeDisplay').textContent;
    if (code && code !== 'Yuklanmoqda...' && code !== 'Xatolik') {
      const message = `🎁 ByZen referral tizimi!\n\nDo'stlaringizni taklif qiling va har bir taklif uchun 1,000 so'm bonus oling!\n\nSizning referral kodingiz: ${code}`;
      
      if (window.Telegram && window.Telegram.WebApp) {
        try {
          window.Telegram.WebApp.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(window.location.href)}&text=${encodeURIComponent(message)}`);
        } catch (error) {
          console.error('Failed to share:', error);
        }
      }
    }
  });

  // Apply referral code
  $('#applyReferralCodeBtn').addEventListener('click', async () => {
    const input = $('#referralCodeInput');
    const error = $('#referralCodeError');
    const btn = $('#applyReferralCodeBtn');
    const code = input.value.trim().toUpperCase();
    
    if (!code) {
      error.textContent = 'Referral kodni kiriting';
      error.classList.remove('hidden');
      return;
    }
    
    btn.classList.add('loading');
    btn.querySelector('.btn-text').classList.add('hidden');
    btn.querySelector('.btn-loading').classList.remove('hidden');
    error.classList.add('hidden');
    
    try {
      const response = await api('/referrals/apply', {
        method: 'POST',
        body: JSON.stringify({ code })
      });
      
      if (response.success) {
        alert(`🎉 Tabriklaymiz! ${response.bonus.toLocaleString()} so'm bonus oldingiz!`);
        input.value = '';
        await loadReferralScreen(); // Refresh stats
        await refreshAll(); // Update balance
      } else {
        error.textContent = response.error || 'Xatolik yuz berdi';
        error.classList.remove('hidden');
      }
    } catch (error) {
      console.error('Failed to apply referral code:', error);
      error.textContent = 'Xatolik yuz berdi';
      error.classList.remove('hidden');
    } finally {
      btn.classList.remove('loading');
      btn.querySelector('.btn-text').classList.remove('hidden');
      btn.querySelector('.btn-loading').classList.add('hidden');
    }
  });

  // Referral screen navigation
  $('#homeReferralOpen').addEventListener('click', () => {
    loadReferralScreen();
  });

  $('#backFromReferral').addEventListener('click', () => {
    $('#referralScreen').classList.add('hidden');
  });

  // Keyboard navigation support
  document.addEventListener('keydown', (e) => {
    // ESC key to go back from screens
    if (e.key === 'Escape') {
      const referralScreen = $('#referralScreen');
      
      if (referralScreen && !referralScreen.classList.contains('hidden')) {
        $('#backFromReferral').click();
      }
    }
    
    // Enter key to submit forms
    if (e.key === 'Enter') {
      const activeElement = document.activeElement;
      if (activeElement && activeElement.id === 'referralCodeInput') {
        $('#applyReferralCodeBtn').click();
      }
    }
  });

  $('#homePromoOpen').addEventListener('click', () => {
    promoCode.value = '';
    promoDialog.showModal();
  });

  $('#homeSupportOpen').addEventListener('click', async () => {
    try {
      const response = await fetch('/api/config');
      const config = await response.json();
      console.log('Config:', config);
      
      if (config.adminUsername) {
        // Remove @ symbol if present
        const username = config.adminUsername.replace('@', '');
        console.log('Opening chat with username:', username);
        tg?.openTelegramLink(`https://t.me/${username}`);
      } else if (config.adminTelegramIds && config.adminTelegramIds.length > 0) {
        // Use the first admin Telegram ID
        const adminId = config.adminTelegramIds[0];
        console.log('Opening chat with ID:', adminId);
        tg?.openTelegramLink(`tg://resolve?domain=user&id=${adminId}`);
      } else {
        alert('Admin username not configured. Please add ADMIN_USERNAME to .env file');
      }
    } catch (error) {
      console.error('Failed to fetch admin username:', error);
      alert('Failed to open support chat');
    }
  });

  document.querySelectorAll('.lang-button').forEach((button) => {
    button.addEventListener('click', () => {
      lang = button.dataset.lang;
      localStorage.setItem('byzen_lang', lang);
      translatePage();
      loadOrders();
    });
  });

  renderCategories();
  translatePage();

// Manual payment initialization
function initManualPayment() {
  console.log('Initializing manual payment...');
  
  // Call the new manual payment init function
  if (typeof window.initManualPaymentView === 'function') {
    window.initManualPaymentView();
  } else {
    console.error('initManualPaymentView function not found');
  }
}

// Initialize application
async function initApp() {
  console.log('Starting app initialization...');
  
  // Check URL parameters for tab navigation
  const urlParams = new URLSearchParams(window.location.search);
  const tabParam = urlParams.get('tab');
  if (tabParam === 'balance') {
    console.log('URL parameter tab=balance detected, setting view to balance');
    setTimeout(() => setView('balance'), 100);
  }
  
  // Force hide loading screen after 3 seconds max
  const loadingTimeout = setTimeout(() => {
    if (loadingScreen && !loadingScreen.classList.contains('hidden')) {
      console.log('Force hiding loading screen due to timeout');
      loadingScreen.classList.add('hidden');
    }
  }, 3000);
  
  // Hide loading screen immediately after basic UI is ready
  setTimeout(() => {
    if (loadingScreen) loadingScreen.classList.add('hidden');
    console.log('Loading screen hidden');
  }, 500); // Small delay to ensure UI is ready
  
  try {
    console.log('Initializing theme...');
    await Promise.race([
      initTheme(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Theme init timeout')), 2000))
    ]).catch(error => {
      console.warn('Theme init failed or timed out:', error);
      // Continue anyway
    });
    
    console.log('Calling refreshAll...');
    await refreshAll();
    console.log('refreshAll completed successfully');
  } catch (error) {
    console.error('Error during refresh:', error);
  } finally {
    clearTimeout(loadingTimeout);
  }
}

async function refreshAll() {
  try {
    // Load data in background without blocking
    Promise.allSettled([loadMe(), loadMlbbMarkets(), loadProducts(), loadOrders(), fetchCategories()])
      .then(async () => {
        console.log('Background data loading completed');
        
        // Preload category images in background
        const categories = await api('/categories');
        const imageUrls = categories
          .filter(cat => cat.image_url)
          .map(cat => {
            const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(cat.image_url)}`;
            return proxyUrl;
          });
        
        preloadImages(imageUrls);
        console.log(`Preloading ${imageUrls.length} category images`);
        
        renderCategories();
      })
      .catch(error => {
        console.error('Error in background loading:', error);
      });
    
    // Render categories immediately with cached data
    renderCategories();
    startOrderTracking();
  } catch (error) {
    console.error('Error in refreshAll:', error);
  }
}

initApp().catch(error => {
  console.error('Fatal error in initApp:', error);
  if (loadingScreen) loadingScreen.classList.add('hidden');
});

// Initialize admin panel after app initialization
setTimeout(() => {
  try {
    adminPanel = initAdminPanel({ api, t, $, money });
    console.log('Admin panel initialized successfully');
  } catch (error) {
    console.error('Failed to initialize admin panel:', error);
  }
}, 1000);

let pullStart = null;
let pullActive = false;

window.addEventListener('touchstart', (event) => {
  if (window.scrollY === 0) {
    pullStart = event.touches[0].clientY;
  }
});

window.addEventListener('touchmove', (event) => {
  if (pullStart === null) return;
  const distance = event.touches[0].clientY - pullStart;
  pullActive = distance > 70;
  pullRefresh.classList.toggle('visible', pullActive);
});

window.addEventListener('touchend', async () => {
  if (pullActive) {
    await refreshAll();
  }
  pullStart = null;
  pullActive = false;
  pullRefresh.classList.remove('visible');
});
