import { initAdminPanel } from './admin-panel.js';
import { toast, showToast } from './toast.js';
import './loading.js';
import './errorHandler.js';

// Telegram WebApp initialization
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

// Maintenance mode check
(async () => {
  try {
    const initDataStr = window.Telegram?.WebApp?.initData || '';
    const maintHeaders = initDataStr ? { 'x-telegram-init-data': initDataStr } : {};
    const maint = await fetch('/api/settings/maintenance_mode', {
      credentials: 'same-origin',
      headers: maintHeaders
    }).then(r => r.json()).catch(() => null);
    if (maint && (maint.value === 'true' || maint.value === true)) {
      document.body.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;padding:32px;text-align:center;background:#07152B;color:#fff">
        <div style="font-size:64px;margin-bottom:24px;">&#x1F527;</div>
        <h2 style="font-size:24px;font-weight:700;margin-bottom:12px;color:#fff">Texnik ishlar davom etmoqda</h2>
        <p style="color:rgba(255,255,255,0.6);font-size:14px;max-width:280px;line-height:1.5">Ilova vaqtincha to'xtatilgan. Tez orada qaytib kelamiz!</p>
      </div>`;
    }
  } catch(e) { /* ignore */ }
})();

  // tg?.enableClosingConfirmation(); // Removed to allow smooth closing without warning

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
let authMethod = null;
let authChecked = false;
let appConfig = { adminUsername: '', botUsername: '' };
let lang = localStorage.getItem('byzen_lang') || 'uz';
let theme = localStorage.getItem('byzen_theme') || 'dark';
let adminPanel = null;
let currentHistoryFilter = 'all';

// Default fallback categories
const DEFAULT_CATEGORIES = [
  { id: 'mlbb', icon: '🎮', title: { uz: 'Mobile Legends', ru: 'Mobile Legends' }, hint: { uz: 'Mobile Legends', ru: 'Mobile Legends' }, image_url: null },
  { id: 'pubg', icon: '⚡', title: { uz: 'PUBG Mobile', ru: 'PUBG Mobile' }, hint: { uz: 'PUBG Mobile', ru: 'PUBG Mobile' }, image_url: null },
  { id: 'freefire', icon: '☄', title: { uz: 'Free Fire', ru: 'Free Fire' }, hint: { uz: 'Free Fire', ru: 'Free Fire' }, image_url: null },
  { id: 'standoff2', icon: '🔫', title: { uz: 'Standoff 2', ru: 'Standoff 2' }, hint: { uz: 'Standoff 2', ru: 'Standoff 2' }, image_url: null },
  { id: 'stars', icon: '✨', title: { uz: 'Telegram Stars', ru: 'Telegram Stars' }, hint: { uz: 'Telegram Stars', ru: 'Telegram Stars' }, image_url: null },
  { id: 'premium', icon: '💠', title: { uz: 'Premium', ru: 'Premium' }, hint: { uz: 'Premium', ru: 'Premium' }, image_url: null }
];

let categories = [...DEFAULT_CATEGORIES];

// Fetch categories from API
async function fetchCategories() {
  try {
    const response = await api('/categories?v=' + Date.now());
    if (response && Array.isArray(response) && response.length > 0) {
      categories = response.map(cat => {
        const displayName = cat.name || cat.label || cat.id;
        return {
          id: cat.id,
          icon: cat.icon || '🎮',
          title: { uz: displayName, ru: displayName },
          hint: { uz: displayName, ru: displayName },
          image_url: cat.image_url || null
        };
      });
    } else if (!categories || categories.length === 0) {
      categories = [...DEFAULT_CATEGORIES];
    }
  } catch (error) {
    console.warn('Failed to fetch categories, using fallback:', error);
    if (!categories || categories.length === 0) {
      categories = [...DEFAULT_CATEGORIES];
    }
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
    telegramOnly: 'Kirish uchun Telegram botdan havola oling',
    guestBannerTitle: 'Hisobingizga kirmagansiz',
    guestBannerDesc: "Xarid qilish va balansni ko'rish uchun Telegram bot orqali kiring.",
    loginViaBot: 'Bot orqali kirish',
    logoutTitle: 'Log out',
    logoutDesc: 'Brauzer sessiyasini tugatish',
    logout: 'Log out',
    topUpBalance: "Hisobni to'ldirish",
    support: "Qo'llab-quvvatlash",
    supportDesc: "Savollar bo'yicha yordam markazi",
    filterAll: 'Hammasi',
    filterGames: "O'yinlar",
    filterServices: 'Servislar',
    depositHistory: 'Depozit tarixi',
    joinedDate: "Ro'yxatdan o'tgan",
    services: 'Xizmatlar',
    settings: 'Sozlamalar',
    installApp: "Telefon ekraniga qo'shish",
    installAppDesc: 'Ilovadek bir bosishda oching',
    inviteFriends: "Do'stlarni taklif qilish",
    inviteFriendsDesc: "Do'stlaringizni taklif qilib bonus oling",
    promoCodesTitle: 'Bonus va chegirma kodlar',
    promoCodesDesc: 'Promo kodni faollashtirish',
    theme: 'Mavzu',
    themeDesc: "Qorong'u yoki yorqin rejim",
    adminSubtitle: 'Boshqaruv markazi',
    loginFirst: 'Avval Telegram bot orqali saytga kiring.',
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
    adminActivate: 'Faollashtirish',
    adminDeactivate: 'Faolsizlantirish',
    adminDelete: 'O‘chirish',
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
    balanceHint: 'Ваш счет и история депозитов.',
    deposit: 'Пополнить',
    promo: 'Промо',
    orders: 'История',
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
    telegramOnly: 'Для входа получите ссылку в Telegram-боте',
    guestBannerTitle: 'Вы не вошли в аккаунт',
    guestBannerDesc: 'Войдите через Telegram-бота для покупок и просмотра баланса.',
    loginViaBot: 'Войти через бота',
    logoutTitle: 'Log out',
    logoutDesc: 'Завершить сессию в браузере',
    logout: 'Log out',
    topUpBalance: 'Пополнить счет',
    support: 'Поддержка',
    supportDesc: 'Центр помощи по вопросам',
    filterAll: 'Все',
    filterGames: 'Игры',
    filterServices: 'Сервисы',
    depositHistory: 'История депозитов',
    joinedDate: 'Дата регистрации',
    services: 'Сервисы',
    settings: 'Настройки',
    installApp: 'Добавить на экран',
    installAppDesc: 'Открывайте как приложение в один клик',
    inviteFriends: 'Пригласить друзей',
    inviteFriendsDesc: 'Приглашайте друзей и получайте бонусы',
    promoCodesTitle: 'Бонус и промокоды',
    promoCodesDesc: 'Активация промокода',
    theme: 'Тема',
    themeDesc: 'Тёмный или светлый режим',
    adminSubtitle: 'Центр управления',
    loginFirst: 'Сначала войдите на сайт через Telegram-бота.',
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
    popular: 'Games',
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
    telegramOnly: 'Get a login link from the Telegram bot',
    guestBannerTitle: 'You are not signed in',
    guestBannerDesc: 'Sign in via the Telegram bot to purchase and view your balance.',
    loginViaBot: 'Sign in via bot',
    logoutTitle: 'Log out',
    logoutDesc: 'End browser session',
    logout: 'Log out',
    topUpBalance: 'Top up balance',
    support: 'Support',
    supportDesc: 'Help center for questions',
    filterAll: 'All',
    filterGames: 'Games',
    filterServices: 'Services',
    depositHistory: 'Deposit history',
    joinedDate: 'Joined date',
    services: 'Services',
    settings: 'Settings',
    installApp: 'Add to home screen',
    installAppDesc: 'Open like an app in one tap',
    inviteFriends: 'Invite friends',
    inviteFriendsDesc: 'Invite friends and earn bonuses',
    promoCodesTitle: 'Bonus & promo codes',
    promoCodesDesc: 'Activate a promo code',
    theme: 'Theme',
    themeDesc: 'Dark or light mode',
    adminSubtitle: 'Control center',
    loginFirst: 'Please sign in via the Telegram bot first.',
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
// const productsEl = \$\('#products'\);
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

function openExternalLink(url) {
  if (!url) return;
  if (tg?.initData && tg?.openTelegramLink && /^https:\/\/t\.me\//i.test(url)) {
    tg.openTelegramLink(url);
  } else if (tg?.initData && tg?.openLink) {
    tg.openLink(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

async function loadAppConfig() {
  try {
    const response = await fetch('/api/config', { credentials: 'same-origin' });
    if (response.ok) {
      appConfig = await response.json();
    }
  } catch (error) {
    console.warn('Failed to load config:', error);
  }
}

async function api(path, options = {}) {
  const baseUrl = window.location.origin; // Use current origin (localhost or tunnel)
  const headers = {
    'content-type': 'application/json',
    ...(initData ? { 'x-telegram-init-data': initData } : {}),
    ...(options.headers || {})
  };
  const response = await fetch(`${baseUrl}/api${path}`, {
    credentials: 'same-origin',
    ...options,
    headers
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
  const currentView = document.querySelector(".view.active");
  const newView = document.getElementById(view + "View") || document.querySelector("#" + view + "View");
  
  if (currentView && currentView !== newView) {
    currentView.classList.remove("active");
  }
  if (newView) {
    newView.classList.add("active"); 
    if (tg?.initData && tg?.BackButton) {
      if (view === "home" || view === "profile") {
        tg.BackButton.hide();
      } else {
        tg.BackButton.show();
      }
    }
  }
  
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });
  
  const topCard = document.querySelector(".top-card");
  if (topCard) {
    topCard.classList.add("hidden");
  }
  
  if (view === "balance") {
    if (typeof renderBalance === "function") renderBalance();
  }
  
  window.scrollTo(0, 0); document.body.scrollTop = 0; document.documentElement.scrollTop = 0;

  if (view === "home") {
    if (typeof selectedCategory !== "undefined") {
        selectedCategory = null;
    }
    const bottomNav = document.querySelector(".bottom-nav");
    if (bottomNav) bottomNav.classList.remove("hidden");
    
    const hCats = document.getElementById("homeCategories");
    if (hCats) hCats.classList.remove("hidden");
    
    const bToHome = document.getElementById("backToHome");
    if (bToHome) bToHome.classList.add("hidden");
    
    const idCheck = document.getElementById("idCheckContainer");
    if (idCheck) idCheck.classList.add("hidden");
    
    const gProds = document.getElementById("gameProducts");
    if (gProds) gProds.innerHTML = "";
    
    const regSec = document.querySelector(".region-section");
    if (regSec) regSec.style.display = "none";

    document.body.classList.remove("manual-payment-active", "auto-payment-active", "manual-payment-success");
  } else if (view === "game") {
    const bToHome = document.getElementById("backToHome");
    if (bToHome) bToHome.classList.remove("hidden");
    const regSec = document.querySelector(".region-section");
    if (regSec) regSec.style.display = "";
  }
}

// app.js and manual-payment-new.js are both loaded as separate <script type="module">
// tags. ES modules each get their own top-level scope, so a plain
// `function setView(){}` here is NOT automatically visible to other modules
// the way it would be in a classic (non-module) script. manual-payment-new.js
// calls setView('balance') / setView('home') directly, so it must be reachable
// as a global. Attaching it to window is what makes that work.
window.setView = setView;

let homeFilterInitialized = false;
let selectedHomeFilter = 'all';
const SERVICE_CATEGORY_IDS = new Set(['stars', 'premium', 'telegram', 'tgstars', 'tgpremium']);

function initHomeFilterPills() {
  if (homeFilterInitialized) return;
  const wrap = document.getElementById('homeFilterPills');
  if (!wrap) return;
  homeFilterInitialized = true;
  wrap.querySelectorAll('.home-filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedHomeFilter = btn.dataset.filter || 'all';
      wrap.querySelectorAll('.home-filter-pill').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderCategories();
    });
  });
}

function renderCategories() {
  initHomeFilterPills();
  const filteredCategories = categories.filter((category) => {
    const id = String(category.id || '').toLowerCase();
    const isService = SERVICE_CATEGORY_IDS.has(id);
    if (selectedHomeFilter === 'games') return !isService;
    if (selectedHomeFilter === 'services') return isService;
    return true;
  });
  const categoryBadges = {
    mlbb: { text: 'Global', cls: 'global' },
    pubg: { text: 'Global', cls: 'global' },
    freefire: { text: 'SNG', cls: 'sng' },
    arenabreakout: { text: 'Global', cls: 'global' },
    standoff2: { text: 'Global', cls: 'global' },
    deltaforce: { text: 'Global', cls: 'global' },
    stars: { text: 'AVTO', cls: 'auto' },
    premium: { text: 'AVTO', cls: 'auto' }
  };
  const html = filteredCategories
    .map((category) => {
      const catId = String(category.id || '').toLowerCase();
      const badge = categoryBadges[catId];
      const badgeHtml = badge ? `<span class="category-badge ${badge.cls}">${badge.text}</span>` : '';
      return `
        <button class="category-card" data-category="${category.id}">
          <span class="category-icon">${getCategoryIcon(category.id, category.image_url)}${badgeHtml}</span>
          <strong>${(category.title && category.title[lang]) || category.title?.uz || category.id}</strong>
        </button>
      `;
    })
    .join('');
  homeCategories.innerHTML = html;

  // Attach CSP-safe image fallback listeners
  homeCategories.querySelectorAll('img[data-fallback-src]').forEach((img) => {
    img.addEventListener('error', function onErr() {
      if (!this.dataset.fb) {
        this.dataset.fb = '1';
        this.src = this.dataset.fallbackSrc;
      } else {
        this.removeEventListener('error', onErr);
        this.style.display = 'none';
      }
    });
  });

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

  // Set category theme attribute & live balance pill
  const gameViewEl = document.getElementById('gameView');
  if (gameViewEl) gameViewEl.dataset.game = String(categoryId || '').toLowerCase();
  const gameBalancePill = document.getElementById('gameBalancePill');
  if (gameBalancePill) {
    gameBalancePill.textContent = me ? money(me.balance || 0, me.currency || 'UZS') : "0 so'm";
  }

  // Update game icon based on category
  const gameIcon = document.querySelector('.game-icon');
  if (gameIcon && category) {
    gameIcon.innerHTML = getCategoryIcon(categoryId, category.image_url);
    gameIcon.querySelectorAll('img[data-fallback-src]').forEach((img) => {
      img.addEventListener('error', function onErr() {
        if (!this.dataset.fb) {
          this.dataset.fb = '1';
          this.src = this.dataset.fallbackSrc;
        } else {
          this.removeEventListener('error', onErr);
          this.style.display = 'none';
        }
      });
    });
  }

  // Disable buy button initially
  if (buyButton) {
    buyButton.disabled = true;
    buyButton.textContent = 'Sotib olish';
  }

  // Real 3D product artwork (MLBB WebPs) + category-aware fallback icons
  function productIcon(name = '', catId = '', isPopular = false) {
    const n = name.toLowerCase();
    const c = String(catId || '').toLowerCase();

    if (c === 'mlbb') {
      if (n.includes('twilight')) {
        return `<img src="/img/products/twilight-pass.webp?v=1" alt="" class="product-icon-img" loading="lazy" />`;
      }
      if (n.includes('weekly') || n.includes('haftalik') || n.includes('pass') || n.includes('bundle') || n.includes('propusk')) {
        return `<img src="/img/products/weekly-pass.webp?v=1" alt="" class="product-icon-img" loading="lazy" />`;
      }
      const firstNumMatch = n.match(/(\d+)/);
      const num = firstNumMatch ? Number(firstNumMatch[1]) : 0;
      const isDouble = n.includes('2x') || n.includes('x2') || n.includes('×2');
      if (isDouble || isPopular) {
        const src = num >= 200 ? '/img/products/diamonds-bag-x2.webp?v=1' : '/img/products/diamonds-pile-x2.webp?v=1';
        return `<img src="${src}" alt="" class="product-icon-img" loading="lazy" />`;
      }
      if (num > 0 && num <= 25) {
        return `<img src="/img/products/diamond-single.webp?v=1" alt="" class="product-icon-img" loading="lazy" />`;
      }
      if (num >= 200) {
        return `<img src="/img/products/diamonds-pile-x2.webp?v=1" alt="" class="product-icon-img" loading="lazy" />`;
      }
      return `<img src="/img/products/diamonds-pair.webp?v=1" alt="" class="product-icon-img" loading="lazy" />`;
    }

    if (n.includes('weekly') || n.includes('haftalik') || n.includes('card') || n.includes('karta') || n.includes('pass') || n.includes('propusk')) return '📇';
    if (n.includes('bundle') || n.includes("to'plam") || n.includes('mega') || n.includes('chest')) return '🎁';
    if (n.includes('skin') || n.includes('hero') || n.includes('qahramon')) return '🦸';
    if (c === 'pubg' || n.includes('uc')) {
      return `<img src="/img/products/pubg-uc.webp?v=1" alt="" class="product-icon-img" loading="lazy" />`;
    }
    if (c === 'premium' || n.includes('premium')) {
      if (n.includes('12')) {
        return `<img src="/img/products/premium-12m.webp?v=1" alt="" class="product-icon-img" loading="lazy" />`;
      }
      if (n.includes('6')) {
        return `<img src="/img/products/premium-6m.webp?v=1" alt="" class="product-icon-img" loading="lazy" />`;
      }
      return `<img src="/img/products/premium-3m.webp?v=1" alt="" class="product-icon-img" loading="lazy" />`;
    }
    if (c === 'stars' || n.includes('star') || n.includes('yulduz')) return '⭐';
    if (c === 'arenabreakout' || n.includes('cash') || n.includes('bond')) return '💵';
    if (c === 'standoff2' || n.includes('gold') || n.includes('coin')) return '🪙';
    return '💎';
  }

  // Telegram Stars calculator card (matches BuyPin layout)
  const starsCalcCard = document.getElementById('starsCalcCard');
  if (starsCalcCard) {
    if (String(categoryId || '').toLowerCase() !== 'stars') {
      starsCalcCard.classList.add('hidden');
      starsCalcCard.innerHTML = '';
    } else {
      const starPackages = products
        .map((p) => {
          const m = String(p.name || '').match(/(\d+)/);
          return m ? { qty: Number(m[1]), product: p } : null;
        })
        .filter((item) => item && item.qty >= 10)
        .sort((a, b) => a.qty - b.qty);

      const basePkg = starPackages.find((s) => s.qty === 50) || starPackages[0];
      const unitRate = basePkg ? Math.round(Number(basePkg.product.price) / basePkg.qty) : 192;
      const minQty = basePkg ? basePkg.qty : 50;
      const maxQty = starPackages.length ? Math.max(...starPackages.map((s) => s.qty)) : 5000;
      const userBalance = Number(me?.balance || 0);
      const maxAffordable = unitRate > 0 ? Math.floor((userBalance / unitRate) * 100) / 100 : 0;
      const quickQtys = [50, 100, 250, 500, 1000].filter((q) => q >= minQty && q <= maxQty);

      starsCalcCard.innerHTML = `
        <div class="stars-calc-heading">IXTIYORIY SUMMA</div>
        <div class="stars-calc-box">
          <label class="stars-calc-label" for="starsQtyInput">Summani kiriting (⭐)</label>
          <div class="stars-calc-input-row">
            <input id="starsQtyInput" type="number" inputmode="numeric" min="${minQty}" max="${maxQty}" placeholder="0" autocomplete="off" />
            <span class="stars-calc-star">⭐</span>
          </div>
          <div class="stars-calc-price-row">
            <span>NARX</span>
            <strong id="starsCalcPrice">—</strong>
          </div>
          <div class="stars-calc-quick">
            ${quickQtys.map((q) => `<button type="button" class="stars-quick-chip" data-star-qty="${q}">${q} ⭐</button>`).join('')}
          </div>
          <div class="stars-calc-meta">
            <p>1 ⭐ ≈ ${unitRate.toLocaleString('uz-UZ')} so'm</p>
            <p class="stars-calc-accent">Maksimal olish mumkin: ${maxAffordable} ⭐ (${money(userBalance, 'UZS')})</p>
            <p>Minimal summa: ${minQty} ⭐</p>
            <p>Maksimal summa: ${maxQty} ⭐</p>
          </div>
        </div>
      `;
      starsCalcCard.classList.remove('hidden');

      const qtyInput = starsCalcCard.querySelector('#starsQtyInput');
      const priceEl = starsCalcCard.querySelector('#starsCalcPrice');
      const quickBtns = starsCalcCard.querySelectorAll('[data-star-qty]');

      const updateStarsCalc = () => {
        const qty = Number(qtyInput?.value || 0);
        quickBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.starQty) === qty));
        if (!qty || qty <= 0) {
          if (priceEl) priceEl.textContent = '—';
          return;
        }
        const exact = starPackages.find((s) => s.qty === qty);
        const estimatedPrice = exact ? Number(exact.product.price) : qty * unitRate;
        if (priceEl) priceEl.textContent = money(estimatedPrice, 'UZS');

        // Highlight & select matching product card if available
        if (exact && productsElement) {
          const matchingCard = productsElement.querySelector(`.product-card[data-order="${exact.product.id}"]`);
          if (matchingCard) {
            productsElement.querySelectorAll('.product-card.selected').forEach((el) => el.classList.remove('selected'));
            matchingCard.classList.add('selected');
            selectedProduct = exact.product;
            if (buyButton) {
              buyButton.disabled = false;
              buyButton.textContent = `${t('buy')} - ${money(exact.product.price, exact.product.currency || 'UZS')}`;
            }
          }
        }
      };

      qtyInput?.addEventListener('input', updateStarsCalc);
      quickBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          if (qtyInput) qtyInput.value = btn.dataset.starQty;
          updateStarsCalc();
        });
      });
    }
  }

  // Render products directly - no artificial delay
  if (productsElement) {
    productsElement.innerHTML =
      products
        .map(
          (product) => `
            <article class="product-card ${product.is_popular ? 'is-hit' : ''}" data-order="${product.id}">
              ${product.is_popular ? `<span class="hit-badge">HIT</span>` : ''}
              <div class="product-icon">${productIcon(product.name, categoryId, product.is_popular)}</div>
              <div class="product-meta">
                <strong>${product.name || 'Unknown Product'}</strong>
                <div class="product-bottom">
                  <span>${money(product.price || 0, product.currency || 'UZS')}</span>
                </div>
              </div>
            </article>
          `
        )
        .join('') || `<p class="empty">${t('catalogHint')}</p>`;
    productsElement.classList.remove('hidden');
  }
}

function getCategoryIcon(categoryId, imageUrl = null) {
  const catKey = String(categoryId || '').toLowerCase();
  const localCategoryImages = {
    mlbb: '/img/categories/mlbb.webp?v=3',
    pubg: '/img/categories/pubg.avif?v=3',
    freefire: '/img/categories/freefire.jpg?v=3',
    arenabreakout: '/img/categories/arenabreakout.avif?v=3',
    stars: '/img/categories/stars.webp?v=3',
    premium: '/img/categories/premium.webp?v=3',
    standoff2: '/img/categories/standoff2.jpg?v=3'
  };
  const localSvgCategories = new Set(['mlbb', 'pubg', 'freefire', 'arenabreakout', 'standoff2', 'deltaforce', 'stars', 'premium']);

  // Prefer custom uploaded images (data URL or local /uploads/ path)
  if (imageUrl && (imageUrl.startsWith('data:image') || imageUrl.startsWith('/uploads/'))) {
    return `<img src="${imageUrl}" alt="${categoryId}" class="category-icon-img" />`;
  }

  // Use exact local category artwork (with SVG fallback)
  if (localCategoryImages[catKey]) {
    return `<img src="${localCategoryImages[catKey]}" data-fallback-src="/img/categories/${catKey}.svg" alt="${categoryId}" class="category-icon-img" />`;
  }

  if (imageUrl) {
    if (imageUrl.startsWith('/')) {
      return `<img src="${imageUrl}?v=10" alt="${categoryId}" class="category-icon-img" />`;
    }
    const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(imageUrl)}`;
    const fallbackSvg = `/img/categories/${catKey}.svg`;
    return `<img src="${proxyUrl}" data-fallback-src="${fallbackSvg}" alt="${categoryId}" class="category-icon-img" />`;
  }

  if (localSvgCategories.has(catKey)) {
    return `<img src="/img/categories/${catKey}.svg" alt="${categoryId}" class="category-icon-img" />`;
  }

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
      const tgFallbackName = telegramUser?.first_name && telegramUser?.last_name
        ? `${telegramUser.first_name} ${telegramUser.last_name}`
        : telegramUser?.first_name || telegramUser?.last_name;
      const userName = checked.displayName || checked.nickname || tgFallbackName || 'Telegram User';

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
            <p>ID: ${checked.target?.playerId || ''}</p>
            <p>Server: ${selectedServer.toUpperCase()}</p>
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
 * Returns a human-readable label + emoji icon for history items
 */
function getHistoryMeta(item) {
  const type = item._source === 'transaction' ? item.type : 'order';
  switch (type) {
    case 'deposit':
      return { icon: '💳', label: 'Depozit', color: 'deposit' };
    case 'referral_bonus':
      return { icon: '🎁', label: 'Referral bonus', color: 'bonus' };
    case 'order':
      return { icon: '🎮', label: item.product_name || 'Xarid', color: 'order' };
    case 'withdrawal':
      return { icon: '📤', label: 'Chiqarish', color: 'withdrawal' };
    default:
      return { icon: '📋', label: type || 'Amaliyot', color: 'default' };
  }
}

function getStatusLabel(status) {
  const map = {
    completed: 'Bajarildi',
    success: 'Bajarildi',
    paid: 'To\'landi',
    pending: 'Kutilmoqda',
    processing: 'Qayta ishlanyapti',
    rejected: 'Rad etildi',
    failed: 'Xato',
    cancelled: 'Bekor',
    expired: 'Muddati o\'tdi',
  };
  return map[status] || status;
}

/**
 * Load and display unified history (orders + transactions) with filtering
 * @returns {Promise<void>}
 */
async function loadOrders() {
  if (!me) {
    ordersEl.innerHTML = `<p class="empty">${t('telegramOnly')}</p>`;
    return;
  }
  ordersEl.innerHTML = `<div class="history-loading"><div class="spinner"></div></div>`;
  try {
    // Fetch orders (game top-ups) and financial transactions in parallel
    const [orders, transactions] = await Promise.all([
      api('/me/orders'),
      api('/me/transactions')
    ]);

    // Normalise orders
    const normOrders = (orders || []).map(o => ({
      ...o,
      _source: 'order',
      _type: 'order',
      _date: o.created_at,
      _amount: o.amount,
      _currency: o.currency || 'UZS',
    }));

    // Normalise transactions
    const normTx = (transactions || []).map(tx => ({
      ...tx,
      _source: 'transaction',
      _type: tx.type,
      _date: tx.created_at,
      _amount: tx.amount,
      _currency: tx.currency || 'UZS',
    }));

    // Merge and sort by date desc
    const all = [...normOrders, ...normTx].sort(
      (a, b) => new Date(b._date) - new Date(a._date)
    );

    // Filter
    let filtered = all;
    if (currentHistoryFilter === 'payments') {
      filtered = all.filter(i => i._type === 'deposit');
    } else if (currentHistoryFilter === 'topups') {
      filtered = all.filter(i => i._source === 'order');
    } else if (currentHistoryFilter === 'rejected') {
      filtered = all.filter(i => ['rejected', 'failed', 'cancelled'].includes(i.status));
    } else if (currentHistoryFilter === 'completed') {
      filtered = all.filter(i => ['completed', 'success', 'paid'].includes(i.status));
    } else if (currentHistoryFilter === 'pending') {
      filtered = all.filter(i => ['pending', 'processing'].includes(i.status));
    } else if (currentHistoryFilter === 'bonuses') {
      filtered = all.filter(i => i._type === 'referral_bonus');
    }

    // Only show the 5 most recent history items
    filtered = filtered.slice(0, 5);

    if (filtered.length === 0) {
      ordersEl.innerHTML = `<div class="history-empty-state">
        <div class="history-empty-icon">📋</div>
        <p class="history-empty-text">${t('noOrders')}</p>
      </div>`;
      return;
    }

    ordersEl.innerHTML = filtered.map(item => {
      const meta = getHistoryMeta(item);
      const dateStr = new Date(item._date).toLocaleDateString('uz-UZ', {
        day: '2-digit', month: 'short', year: 'numeric'
      });
      const timeStr = new Date(item._date).toLocaleTimeString('uz-UZ', {
        hour: '2-digit', minute: '2-digit'
      });
      const amtSign = item._type === 'deposit' || item._type === 'referral_bonus' ? '+' : '-';
      const amtClass = (item._type === 'deposit' || item._type === 'referral_bonus') ? 'amt-positive' : 'amt-negative';
      const statusCls = item.status || 'unknown';

      return `<article class="history-row-v2">
        <div class="hrv2-icon hrv2-${meta.color}">${meta.icon}</div>
        <div class="hrv2-body">
          <div class="hrv2-top">
            <strong class="hrv2-label">${meta.label}</strong>
            <span class="hrv2-amount ${amtClass}">${amtSign}${money(item._amount, item._currency)}</span>
          </div>
          <div class="hrv2-bottom">
            <span class="hrv2-date">${dateStr} · ${timeStr}</span>
            <span class="status ${statusCls}">${getStatusLabel(item.status)}</span>
          </div>
        </div>
      </article>`;
    }).join('');

  } catch (err) {
    console.error('loadOrders error:', err);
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
 * Apply theme to document and Telegram WebApp
 */
function applyTheme(themeName) {
  document.documentElement.setAttribute('data-theme', themeName);
  theme = themeName;
  
  // Sync Telegram WebApp colors if available
  if (tg) {
    if (themeName === 'dark') {
      tg.setHeaderColor?.('#07152B');
      tg.setBackgroundColor?.('#07152B');
    } else {
      tg.setHeaderColor?.('#ffffff');
      tg.setBackgroundColor?.('#ffffff');
    }
  }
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

async function changeLanguage(newLang) {
  lang = newLang;
  localStorage.setItem('byzen_lang', lang);
  translatePage();
  try {
    await api('/me/lang', {
      method: 'PUT',
      body: JSON.stringify({ lang })
    });
  } catch (error) {
    console.error('Failed to save language to backend:', error);
  }
}

/**
 * Initialize theme on app load
 * @returns {Promise<void>}
 */
function initTheme() {
  const localTheme = localStorage.getItem('byzen_theme') || 'dark';
  applyTheme(localTheme);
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
    authMethod = data.authMethod || 'telegram';
    if (me && me.lang && me.lang !== lang) {
      lang = me.lang;
      localStorage.setItem('byzen_lang', lang);
      translatePage();
    }
  } catch (error) {
    console.error('Failed to load user data:', error);
    me = null;
    isAdmin = false;
    authMethod = null;
  } finally {
    authChecked = true;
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
    //console.log('loadProducts: loaded', allProducts.length, 'products');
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
  if (!me) {
    balanceTransactions.innerHTML = `<p class="empty">${t('telegramOnly')}</p>`;
    return;
  }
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
    balanceTransactions.innerHTML = `<p class="empty">${t('telegramOnly')}</p>`;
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
  const tgUser = tg?.initDataUnsafe?.user;
  const firstName = me?.first_name || tgUser?.first_name || '';
  const lastName = me?.last_name || tgUser?.last_name || '';
  const username = me?.username || tgUser?.username || '';

  // Display name: show first name + last name as they are
  const displayName = (firstName && lastName)
    ? `${firstName} ${lastName}`
    : (firstName || lastName || username || 'Foydalanuvchi');

  // Username: use actual username or telegram id
  const displayUsername = username
    ? `@${username.replace(/^@/, '')}`
    : (me?.telegram_id || tgUser?.id ? `@id${me?.telegram_id || tgUser?.id}` : '');

  $('#profileDisplayName').textContent = displayName;
  $('#profileUsername').textContent = displayUsername || '-';
  $('#homeDisplayName').textContent = displayName;
  $('#homeUsername').textContent = displayUsername || '';

  $('#profileTelegramId').textContent = me?.telegram_id || tgUser?.id || '-';
  const profileReferral = $('#profileReferral');
  if (profileReferral) {
    profileReferral.textContent = me?.referral_code || '-';
  }
  $('#adminPanelCard').classList.toggle('hidden', !isAdmin);
  const guestBanner = $('#guestLoginBanner');
  if (guestBanner) {
    guestBanner.classList.toggle('hidden', !authChecked || Boolean(me));
  }
  const guestBtn = $('#guestLoginBtn');
  if (guestBtn && appConfig.botUsername) {
    guestBtn.href = `https://t.me/${appConfig.botUsername.replace(/^@/, '')}`;
  }
  const logoutCard = $('#logoutCard');
  if (logoutCard) {
    logoutCard.classList.toggle('hidden', !(me && authMethod === 'session'));
  }

  $('#profileJoinedDate').textContent = me?.created_at ? new Date(me.created_at).toLocaleDateString('uz-UZ') : '-';

  $('#homeBalance').textContent = Number(me?.balance || 0).toLocaleString('en-US');

  // Set profile photo from Telegram
  const profilePhoto = $('#profilePhoto');
  const avatarPlaceholder = $('.avatar-placeholder');
  const userPhoto = tgUser?.photo_url || (me?.telegram_id ? `/api/me/avatar?u=${encodeURIComponent(me.telegram_id)}` : '');
  
  if (profilePhoto && !profilePhoto.dataset.errWired) {
    profilePhoto.dataset.errWired = '1';
    profilePhoto.addEventListener('error', () => {
      profilePhoto.style.display = 'none';
      if (avatarPlaceholder) avatarPlaceholder.style.display = 'grid';
    });
  }
  if (userPhoto && profilePhoto) {
    profilePhoto.src = userPhoto;
    profilePhoto.style.display = 'block';
    if (avatarPlaceholder) avatarPlaceholder.style.display = 'none';
  } else if (profilePhoto) {
    profilePhoto.style.display = 'none';
    if (avatarPlaceholder) avatarPlaceholder.style.display = 'grid';
  }
  
  // Set home profile photo from Telegram
  const homeProfilePhoto = $('#homeProfilePhoto');
  const homeAvatarPlaceholder = $('#homeView .home-avatar-placeholder');
  
  if (homeProfilePhoto && !homeProfilePhoto.dataset.errWired) {
    homeProfilePhoto.dataset.errWired = '1';
    homeProfilePhoto.addEventListener('error', () => {
      homeProfilePhoto.style.display = 'none';
      if (homeAvatarPlaceholder) homeAvatarPlaceholder.style.display = 'grid';
    });
  }
  if (userPhoto && homeProfilePhoto) {
    homeProfilePhoto.src = userPhoto;
    homeProfilePhoto.style.display = 'block';
    if (homeAvatarPlaceholder) homeAvatarPlaceholder.style.display = 'none';
  } else if (homeProfilePhoto) {
    homeProfilePhoto.style.display = 'none';
    if (homeAvatarPlaceholder) homeAvatarPlaceholder.style.display = 'grid';
  }
}
function openOrder(productId) {
  selectedProduct = allProducts.find((product) => String(product.id) === String(productId));
  if (!selectedProduct) return;
  const checked = checkedTargets[selectedProduct.category];
  if (!checked) {
    window.toast.warning(t('checkFirst'));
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

const confirmOrderBtn = $('#confirmOrder');
if (confirmOrderBtn) confirmOrderBtn.addEventListener('click', async (event) => {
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
      if (!me) {
        window.toast.warning(t('loginFirst'));
        return;
      }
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
          confirmDetails.innerHTML = `${selectedProduct.name} - <strong>${money(selectedProduct.price, selectedProduct.currency)}</strong>`;
          
          // Reset promo fields
          const promoInput = document.getElementById('orderPromoInput');
          const promoMsg = document.getElementById('orderPromoMessage');
          if (promoInput && promoMsg) {
            promoInput.value = '';
            promoInput.dataset.validPromo = '';
            promoMsg.style.display = 'none';
          }

          confirmDialog.showModal();
        }
      }
    });
  }

  // Apply order promo button listener
  const applyOrderPromoBtn = document.getElementById('applyOrderPromoBtn');
  if (applyOrderPromoBtn) {
    applyOrderPromoBtn.addEventListener('click', async () => {
      const code = document.getElementById('orderPromoInput')?.value.trim();
      const msgEl = document.getElementById('orderPromoMessage');
      const confirmDetails = document.getElementById('confirmPurchaseDetails');
      if (!code) return;

      try {
        const res = await api('/promos/validate', {
          method: 'POST',
          body: JSON.stringify({ code, amount: selectedProduct.price })
        });
        
        document.getElementById('orderPromoInput').dataset.validPromo = res.code;
        msgEl.style.display = 'block';
        msgEl.style.color = '#22c55e'; // green
        
        if (res.type === 'discount') {
          msgEl.textContent = `✓ Promo kod qabul qilindi: ${res.discountPercent}% chegirma (${money(res.discountAmount)})`;
          const finalPrice = Math.max(0, selectedProduct.price - res.discountAmount);
          confirmDetails.innerHTML = `${selectedProduct.name} - <del style="color:var(--muted);">${money(selectedProduct.price, selectedProduct.currency)}</del> <strong style="color:#22c55e;">${money(finalPrice, selectedProduct.currency)}</strong>`;
        } else {
          msgEl.textContent = `✓ ${money(res.balanceAmount)} balans qo'shuvchi kod qabul qilindi (xariddan keyin tushadi).`;
        }
      } catch (err) {
        document.getElementById('orderPromoInput').dataset.validPromo = '';
        msgEl.style.display = 'block';
        msgEl.style.color = '#ef4444'; // red
        msgEl.textContent = err.message || 'Xato kod';
        confirmDetails.innerHTML = `${selectedProduct.name} - <strong>${money(selectedProduct.price, selectedProduct.currency)}</strong>`;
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
          window.toast.warning(t('checkFirst'));
          return;
        }

        try {
          const promoCode = document.getElementById('orderPromoInput')?.dataset.validPromo || undefined;
          const fields = parseFields(selectedProduct);
          const body = {
            productId: selectedProduct.id,
            promoCode: promoCode,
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
          window.toast.warning(error.message || 'Xatolik yuz berdi');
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
      window.toast.warning(t('promoRedeemed'));
    } catch (error) {
      window.toast.warning(error.message);
    }
  });

  $('#adminOpen').addEventListener('click', () => {
    if (adminPanel) adminPanel.open();
  });

  $('#logoutBtn')?.addEventListener('click', async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
      me = null;
      isAdmin = false;
      authMethod = null;
      stopOrderTracking();
      renderProfile();
      renderBalance();
      loadOrders();
      window.toast?.success('Sessiyadan chiqildi');
    } catch (error) {
      window.toast?.warning(error.message || 'Xatolik yuz berdi');
    }
  });

  $('#themeToggle').addEventListener('click', () => {
    toggleTheme();
  });

  // Home page action buttons
  $('#homeDepositOpen').addEventListener('click', () => {
    if (!me) {
      window.toast.warning(t('loginFirst'));
      return;
    }
    //console.log('Deposit button clicked - opening payment method dialog');
    const paymentMethodDialog = document.getElementById('paymentMethodDialog');
    if (paymentMethodDialog) {
      paymentMethodDialog.showModal();
    }
  });

  // Payment method selection
  const paymentMethodCards = document.querySelectorAll('.payment-method-card');
  //console.log('Payment method cards found:', paymentMethodCards.length);
  
  paymentMethodCards.forEach(card => {
    card.addEventListener('click', () => {
      const method = card.dataset.method;
      //console.log('Payment method card clicked:', method);
      const paymentMethodDialog = document.getElementById('paymentMethodDialog');
      
      if (method === 'manual') {
        //console.log('Opening manual payment page');
        paymentMethodDialog.close();
        // Hide bottom navigation
        document.body.classList.add('manual-payment-active');
        // Navigate to manual payment view
        setView('manualPayment');
        // Initialize manual payment
        initManualPaymentView();
      } else if (method === 'auto') {
        paymentMethodDialog.close();
        document.body.classList.add('auto-payment-active');
        setView('autoPayment');
        initAutoPayment();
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
      if (!me) {
        window.toast.warning(t('loginFirst'));
        return;
      }
      //console.log('Balance deposit button clicked - opening payment method dialog');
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
    
    // Set loading states
    $('#referralCodeDisplay').textContent = 'Yuklanmoqda...';
    $('#referralCount').textContent = '—';
    $('#referralBonus').textContent = '—';

    try {
      // Generate/get referral code
      const codeResponse = await api('/referrals/generate', { method: 'POST' });
      if (codeResponse.code) {
        const botUsername = appConfig.botUsername || 'mokiapp';
        $('#referralCodeDisplay').textContent = `https://t.me/${botUsername}?start=ref_${codeResponse.code}`;
      }
      
      // Load referral stats
      const statsResponse = await api('/referrals/stats');
      const total = statsResponse.totalReferrals || 0;
      const bonus = Number(statsResponse.totalBonus || 0);
      $('#referralCount').textContent = total;
      $('#referralBonus').textContent = bonus.toLocaleString('uz-UZ');
      
      // Load referral history
      const historyList = $('#referralHistoryList');
      if (statsResponse.recentReferrals && statsResponse.recentReferrals.length > 0) {
        historyList.innerHTML = statsResponse.recentReferrals.map(ref => `
          <div class="ref-history-item">
            <div class="ref-history-avatar">
              ${String(ref.username || ref.telegram_id || '?').charAt(0).toUpperCase()}
            </div>
            <div class="ref-history-info">
              <span class="ref-history-name">${ref.username ? '@' + ref.username : 'Foydalanuvchi #' + ref.telegram_id}</span>
              <span class="ref-history-date">${new Date(ref.created_at).toLocaleDateString('uz-UZ', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
            </div>
            <span class="ref-history-bonus">+${Number(ref.bonus_amount).toLocaleString()} so'm</span>
          </div>
        `).join('');
      } else {
        historyList.innerHTML = `
          <div class="ref-history-empty">
            <span>👥</span>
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
    const btn = $('#copyReferralCodeBtn');
    const btnText = $('#copyBtnText');
    if (code && code !== 'Yuklanmoqda...' && code !== 'Xatolik') {
      try {
        await navigator.clipboard.writeText(code);
        btn.classList.add('ref-copy-success');
        btnText.textContent = '✓';
        setTimeout(() => {
          btn.classList.remove('ref-copy-success');
          btnText.textContent = 'Nusxa';
        }, 1800);
      } catch (error) {
        // Fallback for environments without clipboard API
        const ta = document.createElement('textarea');
        ta.value = code;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        btnText.textContent = '✓';
        setTimeout(() => { btnText.textContent = 'Nusxa'; }, 1800);
      }
    }
  });

  // Share referral code via Telegram
  $('#shareReferralBtn').addEventListener('click', async () => {
    const code = $('#referralCodeDisplay').textContent;
    if (code && code !== 'Yuklanmoqda...' && code !== 'Xatolik') {
      const shareText = `🎁 MOKI — O'yinlar uchun eng qulay to'lov!\n\nDo'stlaringizni taklif qiling va 1,000 so'm bonus oling!\n\n👇 Kirish:`;
      
      try {
        const botUsername = appConfig.botUsername || 'mokiapp';
        const shareUrl = code.startsWith('http') ? code : `https://t.me/${botUsername}?start=ref_${code}`;
        openExternalLink(
          `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`
        );
      } catch (error) {
        console.error('Failed to share:', error);
      }
    }
  });



  // Referral screen navigation
  $('#homeReferralOpen').addEventListener('click', () => {
    if (!me) {
      window.toast.warning(t('loginFirst'));
      return;
    }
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
    if (!me) {
      window.toast.warning(t('loginFirst'));
      return;
    }
    promoCode.value = '';
    promoDialog.showModal();
  });

  $('#homeSupportOpen').addEventListener('click', async () => {
    try {
      const response = await fetch('/api/config', { credentials: 'same-origin' });
      const config = await response.json();
      appConfig = { ...appConfig, ...config };

      if (config.adminUsername) {
        const username = config.adminUsername.replace('@', '');
        openExternalLink(`https://t.me/${username}`);
      } else if (config.adminTelegramIds && config.adminTelegramIds.length > 0) {
        const adminId = config.adminTelegramIds[0];
        openExternalLink(`https://t.me/${adminId}`);
      } else {
        window.toast?.warning('Admin username not configured');
      }
    } catch (error) {
      console.error('Failed to open support chat:', error);
      window.toast?.warning('Failed to open support chat');
    }
  });

  $('#homeSupportOpenHome')?.addEventListener('click', () => {
    $('#homeSupportOpen')?.click();
  });

  // PWA Service Worker registration & Install App button
  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  let deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  const installAppBtn = $('#installAppBtn');
  if (installAppBtn) {
    const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (isStandalone) {
      installAppBtn.classList.add('hidden');
    }
    installAppBtn.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        try {
          await deferredInstallPrompt.userChoice;
        } catch (_) {}
        deferredInstallPrompt = null;
        return;
      }
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
      if (isIOS) {
        window.toast?.info("Safari menyusida «Share» → «Add to Home Screen» ni bosing");
      } else {
        window.toast?.info("Brauzer menyusidan «Ilovani o'rnatish» yoki «Ekranga qo'shish» ni tanlang");
      }
    });
  }


// ── Loading progress helpers ──────────────────────────────────────────────
const loaderFill = document.getElementById('loaderProgressFill');
const loaderText = document.getElementById('loaderProgressText');

function setProgress(pct) {
  const val = Math.min(100, Math.max(0, Math.round(pct)));
  if (loaderFill) loaderFill.style.width = val + '%';
  if (loaderText) loaderText.textContent = val;
}

function hideLoadingScreen() {
  setProgress(100);
  setTimeout(() => {
    if (loadingScreen) {
      loadingScreen.style.transition = 'opacity 0.4s ease';
      loadingScreen.style.opacity = '0';
      setTimeout(() => {
        loadingScreen.classList.add('hidden');
        loadingScreen.style.opacity = '';
        loadingScreen.style.transition = '';
      }, 420);
    }
  }, 300);
}

// ── App initialization with real step-by-step progress ───────────────────
async function initApp() {
  initTheme();
  setProgress(10);
  renderProfile();
  renderCategories();

  let currentProgress = 10;
  function addProgress(amount) {
    currentProgress = Math.min(95, currentProgress + amount);
    setProgress(currentProgress);
  }

  // Safety net: force-hide after 6 seconds no matter what
  const safetyTimer = setTimeout(() => {
    console.warn('[initApp] Safety timeout — hiding loading screen');
    hideLoadingScreen();
  }, 6000);

  const urlParams = new URLSearchParams(window.location.search);
  const tabParam = urlParams.get('tab');

  try {
    // Run all initial loaders in parallel; loadOrders waits for loadMe so session state is ready
    const tasks = [
      loadAppConfig().catch(() => {}),
      loadMe()
        .then(() => {
          addProgress(25);
          return loadOrders().then(() => addProgress(10));
        })
        .catch(e => console.warn('loadMe/loadOrders:', e)),
      fetchCategories().then(() => {
        renderCategories();
        addProgress(25);
      }).catch(e => console.warn('fetchCategories:', e)),
      loadProducts().then(() => addProgress(20)).catch(e => console.warn('loadProducts:', e)),
      loadMlbbMarkets().then(() => addProgress(10)).catch(e => console.warn('loadMlbbMarkets:', e))
    ];

    await Promise.allSettled(tasks);

    // Final render with loaded data
    renderProfile();
    renderCategories();
    setProgress(100);

    // Background tasks (non-blocking)
    if (me) startOrderTracking();
    api('/categories').then(cats => {
      const urls = (cats || [])
        .filter(c => c.image_url)
        .map(c => `/api/proxy-image?url=${encodeURIComponent(c.image_url)}`);
      preloadImages(urls);
    }).catch(() => {});

    if (tabParam === 'balance') {
      setTimeout(() => setView('balance'), 150);
    } else if (window.location.hash === '#admin' && isAdmin && adminPanel) {
      setTimeout(() => adminPanel.open(), 150);
    }
  } catch (err) {
    console.error('[initApp] Error:', err);
  } finally {
    clearTimeout(safetyTimer);
    setTimeout(() => {
      hideLoadingScreen();
    }, 250);
  }
}
async function refreshAll() {
  try {
    await Promise.allSettled([loadMe(), loadMlbbMarkets(), loadProducts(), loadOrders(), fetchCategories()]);
    renderCategories();
  } catch (error) {
    console.error('Error in refreshAll:', error);
  }
}

// Initialize admin panel before initApp so #admin deep-links work right after loadMe
try {
  adminPanel = initAdminPanel({ api, t, $, money });
} catch (error) {
  console.error('Failed to initialize admin panel:', error);
}

initApp().catch(error => {
  console.error('Fatal error in initApp:', error);
  hideLoadingScreen();
});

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

// ============================================================
// Auto Payment (AutoPayCard) — 3-step full-screen flow
// Step 1: amount -> Step 2: pick card -> Step 3: transfer + wait
// ============================================================

const autoPaymentState = {
  amount: null,
  selectedCard: null,
  cards: [],
  orderId: null,
  uniqueAmount: null,
  cardNumber: null,
  pollTimer: null,
  countdownTimer: null,
  deadline: null,
  wired: false
};

function getApEls() {
  return {
    subtitle: document.getElementById('autoPaymentSubtitle'),
    backBtn: document.getElementById('autoPaymentBack'),
    progress: document.getElementById('autoPaymentProgress'),

    stepAmount: document.getElementById('autoPaymentStepAmount'),
    amountInput: document.getElementById('autoPaymentAmount'),
    amountError: document.getElementById('autoPaymentAmountError'),
    chips: document.querySelectorAll('.ap-chip'),
    nextToCardBtn: document.getElementById('autoPaymentNextToCard'),

    stepCard: document.getElementById('autoPaymentStepCard'),
    amountSummary: document.getElementById('autoPaymentAmountSummary'),
    editAmountBtn: document.getElementById('autoPaymentEditAmount'),
    cardsList: document.getElementById('autoPaymentCardsList'),
    createBtn: document.getElementById('autoPaymentCreate'),

    stepPay: document.getElementById('autoPaymentStepPay'),
    uniqueAmountEl: document.getElementById('autoPaymentUniqueAmount'),
    cardNumberEl: document.getElementById('autoPaymentCardNumber'),
    copyCardBtn: document.getElementById('autoPaymentCopyCard'),
    statusDot: document.getElementById('autoPaymentStatusDot'),
    statusEl: document.getElementById('autoPaymentStatus'),
    timerEl: document.getElementById('autoPaymentTimer'),
    cancelWaitingBtn: document.getElementById('autoPaymentCancelWaiting'),

    stepPaid: document.getElementById('autoPaymentStepPaid'),
    paidAmountEl: document.getElementById('autoPaymentPaidAmount'),
    doneBtn: document.getElementById('autoPaymentDone')
  };
}

function initAutoPayment() {
  resetAutoPaymentView();
  if (!autoPaymentState.wired) {
    wireAutoPaymentView();
    autoPaymentState.wired = true;
  }
}

function resetAutoPaymentView() {
  const els = getApEls();
  stopAutoPaymentPolling();

  goToApStep(1);

  els.amountInput.value = '';
  els.amountError.textContent = '';
  els.chips.forEach((chip) => chip.classList.remove('selected'));

  els.cardsList.innerHTML = '<div class="ap-cards-loading">Kartalar yuklanmoqda...</div>';
  els.createBtn.disabled = true;
  els.createBtn.textContent = 'Kartani tanlang';

  autoPaymentState.amount = null;
  autoPaymentState.selectedCard = null;
  autoPaymentState.cards = [];
  autoPaymentState.orderId = null;
  autoPaymentState.uniqueAmount = null;
  autoPaymentState.cardNumber = null;
  autoPaymentState.deadline = null;
}

function exitAutoPayment() {
  stopAutoPaymentPolling();
  document.body.classList.remove('auto-payment-active');
  // Show bottom nav
  const bottomNav = document.querySelector('.bottom-nav');
  if (bottomNav) bottomNav.classList.remove('hidden');
  setView('home');
}

function goToApStep(step) {
  const els = getApEls();

  els.stepAmount.classList.toggle('hidden', step !== 1);
  els.stepCard.classList.toggle('hidden', step !== 2);
  els.stepPay.classList.toggle('hidden', step !== 3);
  els.stepPaid.classList.toggle('hidden', step !== 4);

  const subtitles = {
    1: "Summani kiriting",
    2: "Kartani tanlang",
    3: "Kartaga o'tkazing",
    4: 'Tayyor'
  };
  els.subtitle.textContent = subtitles[step] || '';
  els.backBtn.textContent = step === 4 ? 'Yopish' : 'Bekor qilish';

  if (step <= 3) {
    els.progress.classList.remove('hidden');
    els.progress.querySelectorAll('.ap-progress-step').forEach((node) => {
      const nodeStep = Number(node.dataset.step);
      node.classList.toggle('active', nodeStep === step);
      node.classList.toggle('done', nodeStep < step);
    });
  } else {
    els.progress.classList.add('hidden');
  }
}

function wireAutoPaymentView() {
  const els = getApEls();

  els.backBtn.addEventListener('click', exitAutoPayment);
  els.doneBtn.addEventListener('click', exitAutoPayment);

  els.chips.forEach((chip) => {
    chip.addEventListener('click', () => {
      els.amountInput.value = chip.dataset.val;
      els.chips.forEach((c) => c.classList.remove('selected'));
      chip.classList.add('selected');
      els.amountError.textContent = '';
    });
  });

  els.amountInput.addEventListener('input', () => {
    els.chips.forEach((c) => c.classList.toggle('selected', c.dataset.val === els.amountInput.value));
  });

  els.nextToCardBtn.addEventListener('click', handleAmountNext);
  els.editAmountBtn.addEventListener('click', () => goToApStep(1));

  els.createBtn.addEventListener('click', handleCreateAutoPayment);

  els.cancelWaitingBtn.addEventListener('click', () => {
    resetAutoPaymentView();
  });

  els.copyCardBtn.addEventListener('click', async () => {
    if (!autoPaymentState.cardNumber) return;
    try {
      await navigator.clipboard.writeText(autoPaymentState.cardNumber.replace(/\s/g, ''));
      if (window.Telegram?.WebApp?.HapticFeedback) {
        window.Telegram.WebApp.HapticFeedback.notificationOccurred('success');
      }
      els.copyCardBtn.textContent = 'Nusxalandi';
      els.copyCardBtn.classList.add('copied');
      setTimeout(() => {
        els.copyCardBtn.textContent = 'Nusxalash';
        els.copyCardBtn.classList.remove('copied');
      }, 1500);
    } catch (error) {
      console.error('Copy failed:', error);
    }
  });
}

function handleAmountNext() {
  const els = getApEls();
  els.amountError.textContent = '';

  const amount = Number(els.amountInput.value);
  if (!Number.isInteger(amount) || amount < 1000) {
    els.amountError.textContent = 'Kamida 1,000 so\'m kiriting';
    return;
  }

  autoPaymentState.amount = amount;
  els.amountSummary.textContent = `${amount.toLocaleString('ru-RU')} so'm`;

  goToApStep(2);
  loadAutoPaymentCards();
}

async function loadAutoPaymentCards() {
  const els = getApEls();

  if (autoPaymentState.cards.length > 0) {
    renderAutoPaymentCards();
    return;
  }

  try {
    const data = await api('/deposits/auto/cards');
    autoPaymentState.cards = data.cards || [];

    if (autoPaymentState.cards.length === 0) {
      els.cardsList.innerHTML = '<div class="ap-cards-empty">Ulangan karta topilmadi</div>';
      return;
    }

    renderAutoPaymentCards();
  } catch (error) {
    console.error('Failed to load cards:', error);
    els.cardsList.innerHTML = `<div class="ap-cards-empty">${errorHandler.getMessage(error) || 'Kartalarni yuklab bo\'lmadi'}</div>`;
  }
}

function renderAutoPaymentCards() {
  const els = getApEls();
  els.cardsList.innerHTML = '';

  autoPaymentState.cards.forEach((card) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ap-card-option';
    btn.dataset.last4 = card.card_last4;

    const icon = document.createElement('div');
    icon.className = 'ap-card-icon';
    icon.textContent = card.card_last4.slice(-2);

    const info = document.createElement('div');
    info.className = 'ap-card-info';

    const label = document.createElement('div');
    label.className = 'ap-card-option-label';
    label.textContent = card.label || `Karta *${card.card_last4}`;

    const number = document.createElement('div');
    number.className = 'ap-card-option-number';
    number.textContent = card.number || `**** ${card.card_last4}`;

    info.appendChild(label);
    info.appendChild(number);

    const radio = document.createElement('div');
    radio.className = 'ap-card-radio';

    btn.appendChild(icon);
    btn.appendChild(info);
    btn.appendChild(radio);

    // Cards are cached in state and this list can be re-rendered (e.g. the
    // user goes back to edit the amount, then returns to this step) without
    // resetting the selection — restore the highlight so the UI matches
    // autoPaymentState.selectedCard instead of showing nothing chosen.
    if (autoPaymentState.selectedCard?.card_last4 === card.card_last4) {
      btn.classList.add('selected');
    }

    btn.addEventListener('click', () => selectAutoPaymentCard(card, btn));

    els.cardsList.appendChild(btn);
  });
}

function selectAutoPaymentCard(card, btnEl) {
  const els = getApEls();
  els.cardsList.querySelectorAll('.ap-card-option').forEach((el) => el.classList.remove('selected'));
  btnEl.classList.add('selected');

  autoPaymentState.selectedCard = card;
  els.createBtn.disabled = false;
  els.createBtn.textContent = 'To\'lov yaratish';
}

async function handleCreateAutoPayment() {
  const els = getApEls();

  if (!autoPaymentState.selectedCard) return;

  els.createBtn.disabled = true;
  els.createBtn.textContent = 'Yaratilmoqda...';

  try {
    const data = await api('/deposits/auto', {
      method: 'POST',
      body: JSON.stringify({
        amount: autoPaymentState.amount,
        card_last4: autoPaymentState.selectedCard.card_last4
      })
    });

    autoPaymentState.orderId = data.order_id;
    autoPaymentState.uniqueAmount = data.unique_amount;
    autoPaymentState.cardNumber = data.card_number || null;

    showAutoPaymentWaitingStep(data);
    startAutoPaymentPolling();
  } catch (error) {
    console.error('Failed to create auto payment:', error);
    showToast(errorHandler.getMessage(error) || 'Xatolik yuz berdi', 'error');
    els.createBtn.disabled = false;
    els.createBtn.textContent = 'To\'lov yaratish';
  }
}

function showAutoPaymentWaitingStep(data) {
  const els = getApEls();
  goToApStep(3);

  els.uniqueAmountEl.textContent = `${data.unique_amount.toLocaleString('ru-RU')} so'm`;
  els.cardNumberEl.textContent = data.card_number || autoPaymentState.selectedCard?.number || '-';
  els.statusDot.className = 'ap-status-dot';
  els.statusEl.textContent = 'Kutilmoqda';

  const durationMs = 5 * 60 * 1000;
  autoPaymentState.deadline = Date.now() + durationMs;
  startAutoPaymentCountdown();
}

function startAutoPaymentCountdown() {
  const els = getApEls();

  function tick() {
    const remainingMs = autoPaymentState.deadline - Date.now();
    if (remainingMs <= 0) {
      els.timerEl.textContent = '00:00';
      els.statusEl.textContent = 'Muddati o\'tdi';
      els.statusDot.className = 'ap-status-dot expired';
      stopAutoPaymentPolling();
      return;
    }
    const totalSeconds = Math.ceil(remainingMs / 1000);
    const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
    const seconds = String(totalSeconds % 60).padStart(2, '0');
    els.timerEl.textContent = `${minutes}:${seconds}`;
  }

  tick();
  autoPaymentState.countdownTimer = setInterval(tick, 1000);
}

function startAutoPaymentPolling() {
  if (autoPaymentState.pollTimer) {
    clearInterval(autoPaymentState.pollTimer);
  }

  autoPaymentState.pollTimer = setInterval(async () => {
    if (!autoPaymentState.orderId) return;

    try {
      const result = await api(`/deposits/auto/${autoPaymentState.orderId}/status`, {
        method: 'POST'
      });

      if (result.status === 'paid') {
        handleAutoPaymentPaid();
      } else if (result.status === 'expired') {
        handleAutoPaymentExpired();
      }
    } catch (error) {
      console.error('Status poll failed:', error);
    }
  }, 5000);
}

function stopAutoPaymentPolling() {
  if (autoPaymentState.pollTimer) {
    clearInterval(autoPaymentState.pollTimer);
    autoPaymentState.pollTimer = null;
  }
  if (autoPaymentState.countdownTimer) {
    clearInterval(autoPaymentState.countdownTimer);
    autoPaymentState.countdownTimer = null;
  }
}

function handleAutoPaymentPaid() {
  const els = getApEls();
  stopAutoPaymentPolling();
  els.statusDot.className = 'ap-status-dot paid';
  els.statusEl.textContent = 'Tasdiqlandi';

  if (window.Telegram?.WebApp?.HapticFeedback) {
    window.Telegram.WebApp.HapticFeedback.notificationOccurred('success');
  }

  setTimeout(() => {
    goToApStep(4);
    els.paidAmountEl.textContent = `${autoPaymentState.uniqueAmount.toLocaleString('ru-RU')} so'm hisobingizga tushdi`;

    if (typeof me === 'object' && me) {
      api('/me').then((fresh) => {
        if (fresh && fresh.user) {
          me = fresh.user;
          isAdmin = fresh.isAdmin;
          if (typeof renderBalance === 'function') renderBalance();
        }
      }).catch((err) => console.error('Failed to refresh /me after payment:', err));
    }
  }, 900);
}

function handleAutoPaymentExpired() {
  const els = getApEls();
  stopAutoPaymentPolling();
  els.statusDot.className = 'ap-status-dot expired';
  els.statusEl.textContent = 'Muddati o\'tdi. Iltimos qayta urinib ko\'ring.';
}

if (typeof tg !== 'undefined' && tg?.expand) {
  tg.expand();
}
if (tg?.initData) { document.body.classList.add('tg-webapp-active'); }
if (tg?.BackButton) {
  tg.BackButton.onClick(() => {
    const currentView = document.querySelector('.view.active');
    if (currentView && currentView.id !== 'homeView') {
      setView('home');
      tg.BackButton.hide();
    }
  });
}

// Initialize language buttons
document.querySelectorAll('.lang-button').forEach(btn => {
  btn.addEventListener('click', (e) => {
    const newLang = e.currentTarget.dataset.lang;
    if (newLang) changeLanguage(newLang);
  });
});










