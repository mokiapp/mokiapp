import dotenv from 'dotenv';

dotenv.config();

function numberEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number(raw);
  if (Number.isNaN(parsed)) throw new Error(`Invalid number for ${name}`);
  return parsed;
}

function listEnv(name) {
  return (process.env[name] || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

const rawPublicUrl = process.env.PUBLIC_URL
  || process.env.RENDER_EXTERNAL_URL
  || `http://localhost:${numberEnv('PORT', 3000)}`;
const cleanPublicUrl = rawPublicUrl.trim().replace(/\/+$/, '').replace(/\/app$/i, '');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: numberEnv('PORT', 3000),
  publicUrl: cleanPublicUrl,
  botToken: process.env.BOT_TOKEN || '',
  adminTelegramIds: listEnv('ADMIN_TELEGRAM_IDS'),
  adminApiToken: process.env.ADMIN_API_TOKEN || '',
  adminUsername: process.env.ADMIN_USERNAME || '',
  dbClient: process.env.DB_CLIENT || 'better-sqlite3',
  sqliteFilename: process.env.SQLITE_FILENAME || './data/byzen.sqlite',
  databaseUrl: process.env.DATABASE_URL || '',
  redisUrl: process.env.REDIS_URL || '',
  currency: process.env.DEFAULT_CURRENCY || 'UZS',
  referralBonus: numberEnv('REFERRAL_BONUS', 1000),
  minDeposit: numberEnv('MIN_DEPOSIT', 5000),
  backupGroupId: process.env.BACKUP_GROUP_ID || '',
  backupInterval: process.env.BACKUP_INTERVAL || '0 3 * * *', // Default 3 AM
  paymentInstructions: process.env.PAYMENT_INSTRUCTIONS || 'Send payment proof. Admin will approve your deposit.',
  startFlow: {
    imageUrl: process.env.START_IMAGE_URL || '',
    welcomeText: process.env.START_WELCOME_TEXT || 'Welcome to MOKI.\nBuy products quickly and conveniently through our bot.',
    channelUrl: process.env.START_CHANNEL_URL || 'https://t.me/mokiappshop',
    channelButtonText: process.env.START_CHANNEL_BUTTON_TEXT || '📢 Yangiliklar kanali',
    primaryButtonText: process.env.START_PRIMARY_BUTTON_TEXT || '🛍 Xaridni boshlash'
  },
  reseller: {
    provider: process.env.RESELLER_PROVIDER || 'coindrop',
    baseUrl: process.env.RESELLER_BASE_URL || 'https://coindrop.uz/api/v1',
    apiKey: process.env.RESELLER_API_KEY || '',
    apiSecret: process.env.RESELLER_API_SECRET || '',
    callbackSecret: process.env.RESELLER_CALLBACK_SECRET || ''
  },
  telegramReseller: {
    provider: process.env.TELEGRAM_RESELLER_PROVIDER || 'coindrop',
    baseUrl: process.env.TELEGRAM_RESELLER_BASE_URL || 'https://coindrop.uz/api/v1',
    apiKey: process.env.TELEGRAM_RESELLER_API_KEY || '',
    apiSecret: process.env.TELEGRAM_RESELLER_API_SECRET || '',
    callbackSecret: process.env.TELEGRAM_RESELLER_CALLBACK_SECRET 
  },
  targetCheck: {
    provider: process.env.TARGET_CHECK_PROVIDER || 'rapidapi',
    baseUrl: process.env.TARGET_CHECK_BASE_URL || '',
    apiKey: process.env.TARGET_CHECK_API_KEY || ''
  },
  // Payment providers
  click: {
    merchantId: process.env.CLICK_MERCHANT_ID || '',
    serviceId: process.env.CLICK_SERVICE_ID || '',
    secretKey: process.env.CLICK_SECRET_KEY || ''
  },
  uzcard: {
    merchantId: process.env.UZCARD_MERCHANT_ID || '',
    secretKey: process.env.UZCARD_SECRET_KEY || ''
  },
  humo: {
    merchantId: process.env.HUMO_MERCHANT_ID || '',
    secretKey: process.env.HUMO_SECRET_KEY || ''
  },
  // AutoPayCard payment provider
  autopaycard: {
    baseUrl: process.env.AUTOPAYCARD_BASE_URL || 'https://api.autopaycard.uz',
    apiKey: process.env.AUTOPAYCARD_API_KEY || '',
    webhookUrl: process.env.AUTOPAYCARD_WEBHOOK_URL || '',
    cardLast4: process.env.AUTOPAYCARD_CARD_LAST4 || '',
    cardGmail: process.env.AUTOPAYCARD_CARD_GMAIL || '',
    paymentTimeout: numberEnv('AUTOPAYCARD_PAYMENT_TIMEOUT', 300) // 5 minutes in seconds
  }
};

export function isConfiguredAdmin(telegramId) {
  return env.adminTelegramIds.includes(String(telegramId));
}
