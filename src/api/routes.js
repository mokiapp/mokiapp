import express from 'express';
import crypto from 'crypto';
import { db } from '../db/connection.js';
import { env, isConfiguredAdmin } from '../config/env.js';
import { requireAdminAccess, verifyTelegramInitData, requireAdminApi, requireAdminWebApp, requireTelegramWebApp } from './auth.js';
import { apiRateLimit, paymentRateLimit, orderRateLimit, adminRateLimit } from '../middleware/security.js';
import { cacheMiddleware, cacheControl, invalidateCache, cacheInvalidationPatterns } from '../middleware/cache.js';
import {
  listProducts,
  listAllProducts,
  upsertProduct,
  setProductActive,
  setProductSortOrder,
  MLBB_MARKETS,
  getCategories
} from '../services/products.js';
import { listCategories, setCategoryActive, setCategorySortOrder, setCategoryIconUrl, createCategory, updateCategory, deleteCategory } from '../services/categories.js';
import { getCategoryImage, setCategoryImage, deleteCategoryImage } from '../services/categoryImages.js';
import { createOrder, listOrders, listOrdersForUser, syncOrderStatus, updateOrderStatus, refundOrder } from '../services/orders.js';
import { createDepositRequest, listTransactions, approveDeposit, rejectDeposit, listPendingDeposits } from '../services/wallet.js';
import { createPromo, listPromos, redeemPromo, setPromoActive, validatePromoForOrder } from '../services/promos.js';
import { listUsers } from '../services/users.js';
import { checkTarget } from '../services/targetChecker.js';
import { logAdminAction, getAdminLogs, getAdminStats } from '../services/adminLogs.js';
import { getSetting, getAllSettings, updateSetting, deleteSetting } from '../services/settings.js';
import { getPaymentMethods, getPaymentMethod, createPaymentMethod, updatePaymentMethod, deletePaymentMethod, togglePaymentMethodActive } from '../services/paymentMethods.js';
import { exportOrdersToCSV, exportUsersToCSV, exportTransactionsToCSV, exportAdminLogsToCSV } from '../services/export.js';
import { banUser, unbanUser, updateUserBalance, getUserById, getUsers, searchUsers, getUserByTelegramId } from '../services/userManagement.js';
import { logUserActivity, getUserActivity, getAllUserActivity, getActivityStats } from '../services/userActivity.js';
import { getAllRoles, getRoleById, createRole, updateRole, deleteRole, assignRoleToAdmin, removeRoleFromAdmin, getAdminRoles, hasPermission, getAdminPermissions } from '../services/roles.js';
import { getOrderStatistics, getUserStatistics, getRevenueByDate, getTopProducts, getDepositStatistics, getDashboardStatistics } from '../services/statistics.js';
import {
  createDeposit,
  getDepositById,
  getUserDeposits,
  getAllDeposits,
  updateDepositStatus,
  processAutoPayment,
  getDepositStats,
  getCardInfo,
  updateCardInfo,
  cancelOldPendingDeposits
} from '../services/deposits.js';
import { processAutoPayCardWebhook } from '../services/autopaycard.js';
import { applyReferralCode, getReferralStats, getAllReferrals, getReferralLeaderboard, generateReferralCode } from '../services/referrals.js';
import { getCategoryMarkup } from '../services/categories.js';
import { getBroadcastSegment, countBroadcastSegment, sendBroadcast } from '../services/broadcast.js';
import { resellerClient } from '../services/resellerClient.js';
// import paymentRoutes from '../routes/payment.js'; // Disabled for now

export function createApiRouter(bot, upload) {
  const router = express.Router();

  // Apply general rate limiting to all API routes
  router.use(apiRateLimit);

  // Public maintenance mode check
  router.get('/settings/maintenance_mode', async (req, res, next) => {
    try {
      const setting = await getSetting('maintenance_mode');
      let isMaintenance = setting === 'true';

      if (isMaintenance) {
        try {
          const initData = req.header('x-telegram-init-data') || req.query.initData;
          if (initData) {
            const parsed = verifyTelegramInitData(initData);
            if (parsed && !parsed.error && parsed.user) {
              const tgId = String(parsed.user.id);
              if (isConfiguredAdmin(tgId)) {
                isMaintenance = false;
              } else {
                const adminRec = await db('admins').where({ telegram_id: tgId }).first();
                if (adminRec) isMaintenance = false;
              }
            }
          }
        } catch(e) {
          console.error("Maintenance auth bypass error:", e);
        }
      }

      
      let debugInfo = "None";
      try {
        const initData = req.header('x-telegram-init-data') || req.query.initData;
        const parsed = initData ? verifyTelegramInitData(initData) : null;
        debugInfo = {
           hasInitData: !!initData,
           parsedValid: !!parsed, parsedError: parsed?.error,
           tgId: parsed && parsed.user ? parsed.user.id : null,
           isConfig: (parsed && parsed.user && parsed.user.id) ? isConfiguredAdmin(String(parsed.user.id)) : false,
           rawInitData: initData
        };
      } catch(e) { debugInfo = e.message; }
      res.json({ value: isMaintenance ? 'true' : 'false', debug: debugInfo });
    
    } catch (error) {
      res.json({ value: 'false' });
    }
  });


  // Simple in-memory cache for static data
  const apiCache = new Map();
  const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

  function getCached(key) {
    const cached = apiCache.get(key);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached.data;
    }
    return null;
  }

  function setCached(key, data) {
    apiCache.set(key, { data, timestamp: Date.now() });
  }

  router.get('/health', async (_req, res) => {
    const healthCheck = {
      status: 'ok',
      service: 'byzen-bot',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: env.nodeEnv,
      version: process.env.npm_package_version || '1.0.0',
      checks: {
        database: 'unknown',
        redis: 'unknown'
      }
    };

    // Check database connection
    try {
      await db.raw('SELECT 1');
      healthCheck.checks.database = 'healthy';
    } catch (error) {
      healthCheck.checks.database = 'unhealthy';
      healthCheck.status = 'degraded';
    }

    // Check Redis connection
    try {
      const redis = (await import('../config/redis.js')).getRedis();
      if (redis) {
        await redis.ping();
        healthCheck.checks.redis = 'healthy';
      } else {
        healthCheck.checks.redis = 'not_configured';
      }
    } catch (error) {
      healthCheck.checks.redis = 'unhealthy';
      healthCheck.status = 'degraded';
    }

    const statusCode = healthCheck.status === 'ok' ? 200 : 503;
    res.status(statusCode).json(healthCheck);
  });

  router.get('/config', (_req, res) => {
    const cacheKey = 'config';
    const cached = getCached(cacheKey);
    if (cached) {
      return res.json(cached);
    }
    
    const config = {
      adminUsername: env.adminUsername
    };
    setCached(cacheKey, config);
    res.json(config);
  });

  // ─── Webhook Signature Verification Helpers ─────────────────────────────
  // Verify Coindrop HMAC-SHA256 signature
  function verifyCoindropSignature(req) {
    const secret = env.reseller?.callbackSecret || env.telegramReseller?.callbackSecret;
    if (!secret) return true; // if no secret configured, skip (warn in logs)
    const signature = req.headers['x-coindrop-signature'] || req.headers['x-signature'] || '';
    const computed = crypto.createHmac('sha256', secret)
      .update(JSON.stringify(req.body))
      .digest('hex');
    try {
      return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(computed));
    } catch {
      return false;
    }
  }

  // Verify AutoPayCard signature
  function verifyAutoPayCardSignature(req) {
    const secret = env.autopaycard?.apiKey;
    if (!secret) return true;
    const signature = req.headers['x-autopaycard-signature'] || req.headers['x-signature'] || '';
    const computed = crypto.createHmac('sha256', secret)
      .update(JSON.stringify(req.body))
      .digest('hex');
    try {
      return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(computed));
    } catch {
      return false;
    }
  }

  // Coindrop callback webhook
  router.post('/callbacks/coindrop', async (req, res, next) => {
    try {
      if (!verifyCoindropSignature(req)) {
        console.warn('Coindrop: invalid signature from', req.ip);
        return res.status(401).json({ error: 'Invalid signature' });
      }

      const { amount, transaction_id, status } = req.body;
      
      if (status === 'success' && amount) {
        const deposit = await processAutoPayment(amount, transaction_id);
        
        if (deposit) {
          console.log(`Auto payment processed for deposit #${deposit.id}`);
        }
      }
      
      res.json({ success: true });
    } catch (error) {
      console.error('Coindrop callback error:', error);
      next(error);
    }
  });

  // AutoPayCard callback webhook
  router.post('/callbacks/autopaycard', async (req, res, next) => {
    try {
      if (!verifyAutoPayCardSignature(req)) {
        console.warn('AutoPayCard: invalid signature from', req.ip);
        return res.status(401).json({ error: 'Invalid signature' });
      }

      console.log('AutoPayCard webhook received:', req.body);
      
      const result = await processAutoPayCardWebhook(req.body);
      
      if (!result) {
        return res.status(404).json({ error: 'Deposit not found' });
      }
      
      res.json({ success: true, duplicate: result.duplicate || false });
    } catch (error) {
      console.error('AutoPayCard webhook error:', error);
      next(error);
    }
  });

  // Generic payment callback webhook for auto payments
  router.post('/callbacks/payment', async (req, res, next) => {
    try {
      if (!verifyCoindropSignature(req)) {
        console.warn('Payment callback: invalid signature from', req.ip);
        return res.status(401).json({ error: 'Invalid signature' });
      }

      const { amount, transaction_id, status, provider } = req.body;
      
      if (status === 'success' || status === 'paid' || status === 'completed') {
        const deposit = await processAutoPayment(amount, transaction_id);
        
        if (deposit) {
          console.log(`Auto payment processed via ${provider} for deposit #${deposit.id}`);
        }
      }
      
      res.json({ success: true });
    } catch (error) {
      console.error('Payment callback error:', error);
      next(error);
    }
  });

  // Reseller callback webhook
  router.post('/callbacks/reseller', async (req, res, next) => {
    try {
      const { event, order_id, status, external_ref } = req.body;

      // Find order by external_ref (our public_id)
      const order = await db('orders').where({ public_id: external_ref }).first();
      if (!order) {
        return res.status(404).json({ error: 'Order not found' });
      }

      // Update order status
      const statusMap = {
        'delivered': 'completed',
        'completed': 'completed',
        'failed': 'failed',
        'cancelled': 'cancelled',
        'pending': 'processing',
        'processing': 'processing'
      };

      const newStatus = statusMap[status] || status;
      await db('orders')
        .where({ id: order.id })
        .update({
          status: newStatus,
          reseller_tx_id: order_id,
          updated_at: new Date().toISOString()
        });

      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  router.get('/products', async (req, res, next) => {
    try {
      res.json(await listProducts(req.query.category, req.query.market, req.query.serverId));
    } catch (error) {
      next(error);
    }
  });

  router.get('/mlbb/markets', (_req, res) => {
    res.json(MLBB_MARKETS);
  });

  router.get('/categories', async (_req, res, next) => {
    try {
      res.json(await getCategories());
    } catch (error) {
      next(error);
    }
  });

  // Proxy image endpoint for Telegram images and external URLs
  router.get('/proxy-image', async (req, res, next) => {
    try {
      const imageUrl = req.query.url;
      if (!imageUrl) {
        return res.status(400).json({ error: 'URL parameter is required' });
      }

      console.log('Proxy image request for:', imageUrl);

      // Validate URL to prevent SSRF
      let parsedUrl;
      try {
        parsedUrl = new URL(imageUrl);
      } catch (err) {
         return res.status(400).json({ error: 'Invalid URL format' });
      }

      // Restrict protocol and known internal IPs
      if (parsedUrl.protocol !== 'https:') {
         return res.status(403).json({ error: 'Only HTTPS allowed' });
      }

      const hostname = parsedUrl.hostname;
      // Block common internal/metadata IPs
      if (
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname.startsWith('10.') ||
        hostname.startsWith('192.168.') ||
        hostname.startsWith('169.254.')
      ) {
         return res.status(403).json({ error: 'Internal requests blocked' });
      }

      const response = await fetch(imageUrl, {
        headers: {
          'User-Agent': 'ByZenBot/1.0',
          'Accept': 'image/*, image/jpeg, image/png, image/webp'
        },
        timeout: 5000 // 5 seconds max
      });

      if (!response.ok) {
        console.error('Failed to fetch image:', response.status, response.statusText);
        return res.status(response.status).json({ error: 'Failed to fetch image' });
      }

      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.startsWith('image/')) {
        return res.status(400).json({ error: 'URL does not point to an image' });
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400'); // Cache for 24 hours
      
      const arrayBuffer = await response.arrayBuffer();
      res.send(Buffer.from(arrayBuffer));
    } catch (error) {
      console.error('Proxy image error:', error.message);
      res.status(500).json({ error: 'Failed to proxy image' });
    }
  });

  router.get('/me', requireTelegramWebApp, async (req, res, next) => {
    try {
      const telegramId = String(req.user.telegram_id);
      const dbAdmin = await db('admins').where({ telegram_id: telegramId }).first();
      const isAdmin = isConfiguredAdmin(req.user.telegram_id) || Boolean(dbAdmin);
      
      res.json({
        user: req.user,
        isAdmin,
        theme: req.user.theme || 'dark'
      });
    } catch (error) {
      console.error('/me endpoint error:', error);
      next(error);
    }
  });

  router.put('/me/theme', requireTelegramWebApp, async (req, res, next) => {
    try {
      const { theme } = req.body;
      if (!theme || (theme !== 'dark' && theme !== 'light')) {
        return res.status(400).json({ error: 'Invalid theme' });
      }
      
      await db('users')
        .where({ id: req.user.id })
        .update({ theme });
      
      res.json({ theme });
    } catch (error) {
      console.error('/me/theme endpoint error:', error);
      next(error);
    }
  });

  router.put('/me/lang', requireTelegramWebApp, async (req, res, next) => {
    try {
      const { lang } = req.body;
      if (!lang || !['uz', 'ru', 'en'].includes(lang)) {
        return res.status(400).json({ error: 'Invalid language' });
      }
      
      await db('users')
        .where({ id: req.user.id })
        .update({ lang });
      
      res.json({ lang });
    } catch (error) {
      console.error('/me/lang endpoint error:', error);
      next(error);
    }
  });

  router.get('/me/orders', requireTelegramWebApp, async (req, res, next) => {
    try {
      res.json(await listOrdersForUser(req.user.id, 30));
    } catch (error) {
      next(error);
    }
  });

  router.get('/me/transactions', requireTelegramWebApp, async (req, res, next) => {
    try {
      res.json(await listTransactions(req.user.id, 5));
    } catch (error) {
      next(error);
    }
  });

  router.post('/orders', requireTelegramWebApp, orderRateLimit, async (req, res, next) => {
    try {
      const order = await createOrder({
        userId: req.user.id,
        productId: Number(req.body.productId),
        target: req.body.target || {},
        market: req.body.market,
        region: req.body.region
      });
      res.status(201).json(order);
    } catch (error) {
      next(error);
    }
  });

  router.post('/orders/:id/sync', requireTelegramWebApp, async (req, res, next) => {
    try {
      const order = await syncOrderStatus(Number(req.params.id));
      if (!order || order.user_id !== req.user.id) return res.status(404).json({ error: 'Order not found' });
      res.json(order);
    } catch (error) {
      next(error);
    }
  });

  // New deposit system
  router.post('/deposits', requireTelegramWebApp, paymentRateLimit, async (req, res, next) => {
    try {
      const { amount, paymentMethod, receiptImage } = req.body;
      
      console.log('Deposit request:', { amount, paymentMethod, receiptImage });
      
      // Validate amount
      if (!Number.isFinite(amount) || amount < env.minDeposit) {
        return res.status(400).json({ error: `Minimum deposit is ${env.minDeposit}` });
      }
      
      if (amount > 10000000) {
        return res.status(400).json({ error: 'Maximum deposit amount is 10,000,000' });
      }
      
      // Validate payment method
      if (!['manual', 'auto'].includes(paymentMethod)) {
        return res.status(400).json({ error: 'Invalid payment method' });
      }
      
      // For manual deposits, receipt image is required
      if (paymentMethod === 'manual' && !receiptImage) {
        return res.status(400).json({ error: 'Receipt image is required for manual deposits' });
      }
      
      // Get card info
      const cardInfo = await getCardInfo(paymentMethod);
      console.log('Card info retrieved:', cardInfo);
      
      // Enforce authenticated user context
      const userId = req.user?.id;
      if (!userId) {
         return res.status(401).json({ error: 'Unauthorized: User context required.' });
      }
      const telegramId = req.user?.telegram_id || null;
      
      // Create deposit
      const deposit = await createDeposit({
        userId,
        amount,
        paymentMethod,
        cardInfo: JSON.stringify(cardInfo),
        receiptImage,
        telegramId
      });
      
      console.log('Deposit created successfully:', deposit);
      res.status(201).json({ deposit, cardInfo });
    } catch (error) {
      console.error('Deposit creation error:', error);
      next(error);
    }
  });

  // GET /api/deposits/auto/cards — return active auto-payment cards for the user to pick from
  router.get('/deposits/auto/cards', async (req, res, next) => {
    try {
      const rows = await db('payment_methods')
        .where({ payment_type: 'auto', active: true })
        .orderBy('sort_order', 'asc')
        .orderBy('created_at', 'asc');

      const cards = rows.map((m) => ({
        id: m.id,
        card_last4: m.card_number ? m.card_number.replace(/\s/g, '').slice(-4) : '****',
        label: m.name || `Karta *${m.card_number?.slice(-4) || '****'}`,
        number: m.card_number || '****',
        card_holder: m.card_holder || '',
        bank_name: m.bank_name || ''
      }));

      res.json({ cards });
    } catch (error) {
      next(error);
    }
  });

  router.get('/deposits/history', requireTelegramWebApp, async (req, res, next) => {
    try {
      const { status, paymentMethod, limit, offset } = req.query;
      const deposits = await getUserDeposits(req.user.id, {
        status,
        paymentMethod,
        limit: limit ? parseInt(limit) : 20,
        offset: offset ? parseInt(offset) : 0
      });
      
      res.json({ deposits });
    } catch (error) {
      console.error('Deposit history error:', error);
      next(error);
    }
  });

  router.get('/deposits/card-info', async (req, res, next) => {
    try {
      const { paymentMethod } = req.query;
      const cardInfo = await getCardInfo(paymentMethod || 'manual');
      res.json({ cardInfo });
    } catch (error) {
      next(error);
    }
  });

  router.post('/deposits/upload-receipt', upload.single('receipt'), async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No image file provided' });
      }

      const publicUrl = `${env.publicUrl.replace(/\/$/, '')}/uploads/${req.file.filename}`;
      console.log('Receipt uploaded:', publicUrl, 'for user:', req.user?.id);
      res.json({ url: publicUrl });
    } catch (error) {
      console.error('Receipt upload error:', error);
      next(error);
    }
  });

  // POST /api/deposits/auto — create an auto-payment deposit order
  router.post('/deposits/auto', requireTelegramWebApp, paymentRateLimit, async (req, res, next) => {
    try {
      const { amount, card_last4 } = req.body;

      const amountNum = Number(amount);
      if (!Number.isFinite(amountNum) || amountNum < (env.minDeposit || 1000)) {
        return res.status(400).json({ error: `Minimal summa ${env.minDeposit || 1000} so'm` });
      }

      // Find the chosen card from our payment_methods table
      const rows = await db('payment_methods')
        .where({ payment_type: 'auto', active: true })
        .orderBy('sort_order', 'asc');

      const chosenCard = rows.find((m) => {
        const last4 = m.card_number ? m.card_number.replace(/\s/g, '').slice(-4) : null;
        return last4 === card_last4;
      }) || rows[0]; // fallback to first active auto card if not matched by last4

      if (!chosenCard) {
        return res.status(400).json({ error: 'Auto to\'lov kartasi topilmadi' });
      }

      const cardLast4 = chosenCard.card_number ? chosenCard.card_number.replace(/\s/g, '').slice(-4) : '****';

      // Try AutoPayCard API first (if configured)
      let orderId = null;
      let uniqueAmount = amountNum;
      let expiresAt = new Date(Date.now() + (env.autopaycard.paymentTimeout || 300) * 1000);

      if (env.autopaycard.apiKey && env.autopaycard.cardLast4 && env.autopaycard.cardGmail) {
        try {
          const { createAutoPayCardPayment } = await import('../services/autopaycard.js');
          const payment = await createAutoPayCardPayment({
            amount: amountNum,
            clientUserId: req.user.telegram_id || req.user.id,
            clientUserData: { source: 'webapp' }
          });
          orderId = payment.order_id;
          uniqueAmount = payment.unique_amount || amountNum;
          expiresAt = payment.expires_at || expiresAt;
        } catch (apiErr) {
          console.warn('AutoPayCard API not available, using manual-approve flow:', apiErr.message);
        }
      }

      // Create deposit record in DB
      const [deposit] = await db('deposits')
        .insert({
          user_id: req.user.id,
          amount: amountNum,
          unique_amount: uniqueAmount,
          payment_method: 'auto',
          status: 'pending',
          order_id: orderId,
          card_info: JSON.stringify({
            cardNumber: chosenCard.card_number,
            cardHolder: chosenCard.card_holder || 'BYZEN',
            bank: chosenCard.bank_name,
            card_last4: cardLast4
          }),
          expires_at: expiresAt,
          created_at: new Date(),
          updated_at: new Date()
        })
        .returning('*');

      const depositId = deposit?.id;

      return res.json({
        success: true,
        order_id: orderId || `manual-${depositId}`,
        unique_amount: uniqueAmount,
        card_number: chosenCard.card_number || `**** **** **** ${cardLast4}`,
        card_label: chosenCard.name || `Karta *${cardLast4}`,
        card_holder: chosenCard.card_holder || 'BYZEN',
        bank_name: chosenCard.bank_name || '',
        expires_at: expiresAt
      });
    } catch (error) {
      console.error('Auto deposit creation error:', error);
      next(error);
    }
  });

  // POST /api/deposits/auto/:orderId/status — poll deposit status
  router.post('/deposits/auto/:orderId/status', requireTelegramWebApp, async (req, res, next) => {
    try {
      const { orderId } = req.params;
      let deposit;

      if (orderId.startsWith('manual-')) {
        // Format: manual-{depositId} — search by primary key id
        const depositId = Number(orderId.replace('manual-', ''));
        deposit = await db('deposits')
          .where({ id: depositId, user_id: req.user.id })
          .first();
      } else {
        // Real AutoPayCard order_id
        deposit = await db('deposits')
          .where({ order_id: orderId, user_id: req.user.id })
          .first();
      }

      if (!deposit) {
        return res.status(404).json({ error: 'Buyurtma topilmadi' });
      }

      // Check expiration
      if (deposit.status === 'pending' && deposit.expires_at && new Date(deposit.expires_at) < new Date()) {
        await db('deposits').where({ id: deposit.id }).update({ status: 'expired', updated_at: new Date() });
        return res.json({ status: 'expired' });
      }

      return res.json({ status: deposit.status });
    } catch (error) {
      next(error);
    }
  });



  router.post('/deposits/stars', requireTelegramWebApp, async (req, res, next) => {
    try {
      const amount = Number(req.body.amount);
      if (!Number.isFinite(amount) || amount < 1) {
        return res.status(400).json({ error: 'Minimum Stars amount is 1' });
      }
      
      // For now, create a deposit request with Stars metadata
      const tx = await createDepositRequest(req.user.id, amount, { payment_method: 'stars' });
      res.status(201).json({ transaction: tx, instructions: 'Stars payment processed' });
    } catch (error) {
      next(error);
    }
  });


  router.post('/promos/redeem', requireTelegramWebApp, async (req, res, next) => {
    try {
      const amount = req.body.orderAmount ? Number(req.body.orderAmount) : 0;
      res.json(await redeemPromo(req.user.id, req.body.code, amount));
    } catch (error) {
      next(error);
    }
  });

  // Validate promo code without redeeming it (for real-time preview)
  router.post('/promos/validate', requireTelegramWebApp, async (req, res, next) => {
    try {
      const { code, amount } = req.body;
      if (!code) return res.status(400).json({ error: 'code is required' });
      const result = await validatePromoForOrder(code, Number(amount || 0));
      res.json({
        valid: true,
        type: result.promo.type,
        discountAmount: result.discountAmount,
        discountPercent: result.discountPercent || 0,
        balanceAmount: result.promo.type === 'balance' ? Number(result.promo.amount) : 0,
        code: result.promo.code
      });
    } catch (error) {
      res.status(400).json({ valid: false, error: error.message });
    }
  });


  router.post('/referrals/apply', requireTelegramWebApp, async (req, res, next) => {
    try {
      const { code } = req.body;
      if (!code) {
        return res.status(400).json({ error: 'Referral code is required' });
      }
      res.json(await applyReferralCode(req.user.id, code));
    } catch (error) {
      next(error);
    }
  });

  router.get('/referrals/stats', requireTelegramWebApp, async (req, res, next) => {
    try {
      res.json(await getReferralStats(req.user.id));
    } catch (error) {
      next(error);
    }
  });

  router.post('/referrals/generate', requireTelegramWebApp, async (req, res, next) => {
    try {
      const code = await generateReferralCode(req.user.id);
      res.json({ code });
    } catch (error) {
      next(error);
    }
  });

  router.post('/check-target', requireTelegramWebApp, async (req, res, next) => {
    try {
      res.json(await checkTarget({
        category: req.body.category,
        target: req.body.target || {}
      }));
    } catch (error) {
      next(error);
    }
  });

  // ——— ADMIN ROUTES (Requires Admin Auth) ──────────────────────────────────────
  const admin = express.Router();
  admin.use(adminRateLimit);
  admin.use(requireAdminAccess);

  admin.get('/me', (req, res) => {
    res.json({
      admin: req.adminRecord || { role: 'superadmin' },
      permissions: req.adminPermissions || []
    });
  });

  // New deposit management for admin
  admin.get('/deposits', async (req, res, next) => {
    try {
      const { status, paymentMethod, userId, limit, offset } = req.query;
      const deposits = await getAllDeposits({
        status,
        paymentMethod,
        userId: userId ? parseInt(userId) : undefined,
        limit: limit ? parseInt(limit) : 50,
        offset: offset ? parseInt(offset) : 0
      });
      res.json({ deposits });
    } catch (error) {
      next(error);
    }
  });

  admin.get('/deposits/stats', async (req, res, next) => {
    try {
      const { userId } = req.query;
      const stats = await getDepositStats({ userId: userId ? parseInt(userId) : undefined });
      res.json(stats);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/stats/chart', async (req, res, next) => {
    try {
      const revenue = await getRevenueByDate('daily');
      res.json(revenue);
    } catch (error) {
      next(error);
    }
  });

  admin.post('/deposits/:id/approve', async (req, res, next) => {
    try {
      const depositId = Number(req.params.id);
      const deposit = await getDepositById(depositId);

      if (!deposit) return res.status(404).json({ error: 'Deposit not found' });

      if (deposit.status !== 'pending') {
        return res.status(400).json({ error: `Deposit already ${deposit.status}` });
      }

      // 1. Mark deposit as paid
      const updated = await updateDepositStatus(depositId, 'paid', { adminId: req.adminRecord?.id });

      // 2. Add balance to user
      await updateUserBalance(deposit.user_id, deposit.amount);

      // 3. Create transaction record (reference is NOT NULL UNIQUE)
      const reference = `dep-${depositId}-${Date.now()}`;
      await db('transactions').insert({
        user_id: deposit.user_id,
        type: 'deposit',
        amount: deposit.amount,
        status: 'completed',
        provider: deposit.payment_method || 'manual',
        reference,
        meta_json: JSON.stringify({ deposit_id: depositId, approved_by: req.adminRecord?.id }),
        created_at: new Date(),
        updated_at: new Date()
      });

      // 4. Log admin action
      await logAdminAction(req.adminRecord?.id, 'approve_deposit', `Approved deposit #${depositId} for ${deposit.amount}`);

      // 5. Send Telegram notification to user
      try {
        const user = await db('users').where({ id: deposit.user_id }).first();
        if (user?.telegram_id && bot?.telegram) {
          const formattedAmount = Number(deposit.amount).toLocaleString('uz-UZ');
          await bot.telegram.sendMessage(
            user.telegram_id,
            `✅ To'lovingiz tasdiqlandi!\n\n💰 Summa: ${formattedAmount} so'm\n💳 Yangi balans: ${Number(Number(user.balance) + Number(deposit.amount)).toLocaleString('uz-UZ')} so'm\n\nRahmat! Xaridlaringiz muborak bo'lsin! 🎉`
          );
        }
      } catch (notifyErr) {
        console.error('Failed to notify user about approved deposit:', notifyErr.message);
      }

      res.json({ success: true, deposit: updated });
    } catch (error) {
      console.error('Deposit approval error:', error);
      next(error);
    }
  });

  admin.post('/deposits/:id/reject', async (req, res, next) => {
    try {
      const { reason } = req.body;
      const depositId = Number(req.params.id);

      const deposit = await getDepositById(depositId);
      if (!deposit) return res.status(404).json({ error: 'Deposit not found' });

      const updated = await updateDepositStatus(depositId, 'cancelled', {
        adminId: req.adminRecord?.id,
        cancelReason: reason
      });
      
      // Log admin action
      await logAdminAction(req.adminRecord?.id, 'reject_deposit', `Rejected deposit #${depositId}: ${reason}`);

      // Send Telegram notification to user
      try {
        const user = await db('users').where({ id: deposit.user_id }).first();
        if (user?.telegram_id && bot?.telegram) {
          const formattedAmount = Number(deposit.amount).toLocaleString('uz-UZ');
          await bot.telegram.sendMessage(
            user.telegram_id,
            `❌ To'lovingiz rad etildi.\n\n💰 Summa: ${formattedAmount} so'm\n📝 Sabab: ${reason || 'Ko\'rsatilmagan'}\n\nIltimos, qayta urinib ko'ring yoki admin bilan bog'laning.`
          );
        }
      } catch (notifyErr) {
        console.error('Failed to notify user about rejected deposit:', notifyErr.message);
      }

      res.json({ success: true, deposit: updated });
    } catch (error) {
      next(error);
    }
  });


  // Update card information
  admin.post('/card-info', async (req, res, next) => {
    try {
      const { paymentMethod, cardNumber, cardHolder, bank } = req.body;
      
      if (!['manual', 'auto'].includes(paymentMethod)) {
        return res.status(400).json({ error: 'Invalid payment method' });
      }
      
      if (!cardNumber) {
        return res.status(400).json({ error: 'Card number is required' });
      }
      
      await updateCardInfo(paymentMethod, {
        cardNumber,
        cardHolder: cardHolder || 'BYZEN',
        bank: bank || (paymentMethod === 'manual' ? 'Uzcard' : 'Humo')
      });
      
      // Log admin action
      await logAdminAction(req.adminRecord?.id, 'update_card_info', `Updated ${paymentMethod} card info`);
      
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  // Get card information
  admin.get('/card-info', async (req, res, next) => {
    try {
      const { paymentMethod } = req.query;
      
      if (!paymentMethod || !['manual', 'auto'].includes(paymentMethod)) {
        return res.status(400).json({ error: 'Invalid payment method' });
      }
      
      const cardInfo = await getCardInfo(paymentMethod);
      
      res.json({ success: true, cardInfo });
    } catch (error) {
      next(error);
    }
  });

  // Get all payment methods (for multi-card management)
  admin.get('/payment-methods', async (req, res, next) => {
    try {
      const methods = await db('payment_methods')
        .select('*')
        .orderBy('sort_order', 'asc')
        .orderBy('created_at', 'desc');
      
      res.json({ success: true, methods });
    } catch (error) {
      next(error);
    }
  });

  // Create new payment method
  admin.post('/payment-methods', async (req, res, next) => {
    try {
      const { name, cardNumber, cardHolder, bankName, paymentType, active, sortOrder } = req.body;
      
      if (!name) {
        return res.status(400).json({ error: 'Name is required' });
      }
      
      if (!cardNumber) {
        return res.status(400).json({ error: 'Card number is required' });
      }
      
      const [method] = await db('payment_methods')
        .insert({
          name,
          card_number: cardNumber,
          card_holder: cardHolder || 'BYZEN',
          bank_name: bankName || 'Uzcard',
          payment_type: paymentType || 'manual',
          active: active !== undefined ? active : true,
          sort_order: sortOrder || 0,
          updated_by: req.adminRecord?.id,
          created_at: new Date(),
          updated_at: new Date()
        })
        .returning('*');
      
      // Log admin action
      await logAdminAction(req.adminRecord?.id, 'create_payment_method', `Created payment method: ${name}`);
      
      res.json({ success: true, method });
    } catch (error) {
      next(error);
    }
  });

  // Update payment method
  admin.put('/payment-methods/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const { name, cardNumber, cardHolder, bankName, paymentType, active, sortOrder } = req.body;
      
      const updateData = {
        updated_at: new Date()
      };
      
      if (name !== undefined) updateData.name = name;
      if (cardNumber !== undefined) updateData.card_number = cardNumber;
      if (cardHolder !== undefined) updateData.card_holder = cardHolder;
      if (bankName !== undefined) updateData.bank_name = bankName;
      if (paymentType !== undefined) updateData.payment_type = paymentType;
      if (active !== undefined) updateData.active = active;
      if (sortOrder !== undefined) updateData.sort_order = sortOrder;
      
      const [method] = await db('payment_methods')
        .where({ id })
        .update(updateData)
        .returning('*');
      
      if (!method) {
        return res.status(404).json({ error: 'Payment method not found' });
      }
      
      // Log admin action
      await logAdminAction(req.adminRecord?.id, 'update_payment_method', `Updated payment method: ${method.name}`);
      
      res.json({ success: true, method });
    } catch (error) {
      next(error);
    }
  });

  // Delete payment method
  admin.delete('/payment-methods/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      
      const method = await db('payment_methods').where({ id }).first();
      
      if (!method) {
        return res.status(404).json({ error: 'Payment method not found' });
      }
      
      await db('payment_methods').where({ id }).del();
      
      // Log admin action
      await logAdminAction(req.adminRecord?.id, 'delete_payment_method', `Deleted payment method: ${method.name}`);
      
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  // Toggle payment method active status
  admin.patch('/payment-methods/:id/active', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const { active } = req.body;
      
      const [method] = await db('payment_methods')
        .where({ id })
        .update({ active, updated_at: new Date() })
        .returning('*');
      
      if (!method) {
        return res.status(404).json({ error: 'Payment method not found' });
      }
      
      // Log admin action
      await logAdminAction(req.adminRecord?.id, 'toggle_payment_method', `Toggled payment method: ${method.name} to ${active}`);
      
      res.json({ success: true, method });
    } catch (error) {
      next(error);
    }
  });

  admin.post('/deposits/:id/process-auto', async (req, res, next) => {
    try {
      const { uniqueAmount, transactionId } = req.body;
      const deposit = await processAutoPayment(uniqueAmount, transactionId);
      
      if (!deposit) {
        return res.status(404).json({ error: 'No pending deposit found with this unique amount' });
      }
      
      res.json({ success: true, deposit });
    } catch (error) {
      next(error);
    }
  });

  admin.get('/orders', async (_req, res, next) => {
    try {
      res.json(await listOrders(200));
    } catch (error) {
      next(error);
    }
  });

  admin.get('/orders/:id', async (req, res, next) => {
    try {
      const order = await db('orders')
        .select(
          'orders.*',
          'users.username',
          'users.telegram_id',
          'products.name as product_name',
          'products.category as product_category'
        )
        .leftJoin('users', 'orders.user_id', 'users.id')
        .leftJoin('products', 'orders.product_id', 'products.id')
        .where('orders.id', Number(req.params.id))
        .first();
      
      if (!order) {
        return res.status(404).json({ error: 'Order not found' });
      }
      
      res.json(order);
    } catch (error) {
      next(error);
    }
  });

  admin.put('/orders/:id/status', async (req, res, next) => {
    try {
      const { status } = req.body;
      const validStatuses = ['pending', 'processing', 'completed', 'failed', 'cancelled'];
      
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
      }
      
      await db('orders')
        .where({ id: Number(req.params.id) })
        .update({
          status,
          updated_at: db.fn.now()
        });
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'update_status',
        entityType: 'order',
        entityId: Number(req.params.id),
        details: { status },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.json({ success: true, status });
    } catch (error) {
      next(error);
    }
  });

  admin.post('/orders/:id/cancel', async (req, res, next) => {
    try {
      const { reason } = req.body;
      
      await db('orders')
        .where({ id: Number(req.params.id) })
        .update({
          status: 'cancelled',
          error_message: reason || 'Cancelled by admin',
          updated_at: db.fn.now()
        });
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'cancel',
        entityType: 'order',
        entityId: Number(req.params.id),
        details: { reason },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  admin.get('/users', async (req, res, next) => {
    try {
      const { banned_only, active_only, limit = 100, offset = 0 } = req.query;
      const users = await getUsers({
        bannedOnly: banned_only === 'true',
        activeOnly: active_only === 'true',
        limit: Number(limit),
        offset: Number(offset)
      });
      res.json(users);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/users/search', async (req, res, next) => {
    try {
      const { q, limit = 20 } = req.query;
      if (!q) {
        return res.status(400).json({ error: 'Search query is required' });
      }
      const users = await searchUsers(q, Number(limit));
      res.json(users);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/users/:id', async (req, res, next) => {
    try {
      const user = await getUserById(Number(req.params.id));
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }
      res.json(user);
    } catch (error) {
      next(error);
    }
  });

  admin.post('/users/:id/ban', async (req, res, next) => {
    try {
      const { reason } = req.body;
      const user = await banUser(Number(req.params.id), reason, req.adminRecord?.id);
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'ban',
        entityType: 'user',
        entityId: Number(req.params.id),
        details: { reason },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.json(user);
    } catch (error) {
      next(error);
    }
  });

  admin.post('/users/:id/unban', async (req, res, next) => {
    try {
      const user = await unbanUser(Number(req.params.id), req.adminRecord?.id);
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'unban',
        entityType: 'user',
        entityId: Number(req.params.id),
        details: {},
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.json(user);
    } catch (error) {
      next(error);
    }
  });

  admin.put('/users/:id/balance', async (req, res, next) => {
    try {
      const { amount, reason } = req.body;
      const user = await updateUserBalance(Number(req.params.id), Number(amount), reason, req.adminRecord?.id);
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'update_balance',
        entityType: 'user',
        entityId: Number(req.params.id),
        details: { amount, reason },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.json(user);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/logs', async (req, res, next) => {
    try {
      const { admin_id, action, entity_type, limit = 100, offset = 0 } = req.query;
      const logs = await getAdminLogs({
        adminId: admin_id ? Number(admin_id) : null,
        action,
        entityType: entity_type,
        limit: Number(limit),
        offset: Number(offset)
      });
      res.json(logs);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/logs/stats', async (req, res, next) => {
    try {
      const { admin_id } = req.query;
      const stats = await getAdminStats(admin_id ? Number(admin_id) : null);
      res.json(stats);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/settings', async (_req, res, next) => {
    try {
      const settings = await getAllSettings();
      res.json(settings);
    } catch (error) {
      next(error);
    }
  });

  admin.put('/settings/:key', async (req, res, next) => {
    try {
      const { key } = req.params;
      const { value, type, description } = req.body;
      
      const setting = await updateSetting(
        key,
        value,
        type || 'string',
        description,
        req.adminRecord?.id || null
      );
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'update',
        entityType: 'setting',
        entityId: null,
        details: { key, value, type },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.json({ key, value: setting });
    } catch (error) {
      next(error);
    }
  });

  admin.delete('/settings/:key', async (req, res, next) => {
    try {
      const { key } = req.params;
      
      await deleteSetting(key);
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'delete',
        entityType: 'setting',
        entityId: null,
        details: { key },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  admin.get('/payment-methods', async (req, res, next) => {
    try {
      const { active_only } = req.query;
      const methods = await getPaymentMethods(active_only !== 'false');
      res.json({ methods });
    } catch (error) {
      next(error);
    }
  });

  admin.post('/payment-methods', async (req, res, next) => {
    try {
      console.log('=== PAYMENT METHOD CREATION START ===');
      console.log('Request body:', JSON.stringify(req.body, null, 2));
      console.log('paymentType from request:', req.body.paymentType);
      
      // Map camelCase to snake_case for database
      const paymentData = {
        name: req.body.name,
        card_number: req.body.cardNumber,
        card_holder: req.body.cardHolder,
        bank_name: req.body.bankName,
        payment_type: req.body.paymentType || 'manual',
        active: req.body.active !== undefined ? req.body.active : true,
        sort_order: req.body.sortOrder || 0
      };
      
      console.log('Mapped payment data:', JSON.stringify(paymentData, null, 2));
      console.log('payment_type in mapped data:', paymentData.payment_type);
      
      const method = await createPaymentMethod(paymentData, req.adminRecord?.id);
      
      console.log('Created payment method:', JSON.stringify(method, null, 2));
      console.log('payment_type in result:', method.payment_type);
      console.log('=== PAYMENT METHOD CREATION END ===');
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'create',
        entityType: 'payment_method',
        entityId: method.id,
        details: { name: method.name, payment_type: method.payment_type },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.status(201).json(method);
    } catch (error) {
      console.error('Payment method creation error:', error);
      next(error);
    }
  });

  admin.put('/payment-methods/:id', async (req, res, next) => {
    try {
      const method = await updatePaymentMethod(Number(req.params.id), req.body, req.adminRecord?.id);
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'update',
        entityType: 'payment_method',
        entityId: method.id,
        details: { name: method.name },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.json(method);
    } catch (error) {
      next(error);
    }
  });

  admin.delete('/payment-methods/:id', async (req, res, next) => {
    try {
      await deletePaymentMethod(Number(req.params.id));
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'delete',
        entityType: 'payment_method',
        entityId: Number(req.params.id),
        details: {},
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/payment-methods/:id/active', async (req, res, next) => {
    try {
      const { active } = req.body;
      const method = await togglePaymentMethodActive(Number(req.params.id), active, req.adminRecord?.id);
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'toggle_active',
        entityType: 'payment_method',
        entityId: method.id,
        details: { active },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.json(method);
    } catch (error) {
      next(error);
    }
  });

  admin.post('/export/orders', async (req, res, next) => {
      try {
        const csv = await exportOrdersToCSV(req.body || {});
        await bot.telegram.sendDocument(req.adminRecord.telegram_id, {
          source: Buffer.from(csv, 'utf-8'),
          filename: 'orders_export.csv'
        }, { caption: "Buyurtmalar ro'yxati eksport qilindi" });
        res.json({ success: true, message: "Fayl bot orqali yuborildi!" });
      } catch (error) {
      next(error);
    }
  });

  admin.post('/export/users', async (req, res, next) => {
      try {
        const csv = await exportUsersToCSV(req.body || {});
        await bot.telegram.sendDocument(req.adminRecord.telegram_id, {
          source: Buffer.from(csv, 'utf-8'),
          filename: 'users_export.csv'
        }, { caption: "Foydalanuvchilar ro'yxati eksport qilindi" });
        res.json({ success: true, message: "Fayl bot orqali yuborildi!" });
      } catch (error) {
      next(error);
    }
  });

  admin.post('/export/transactions', async (req, res, next) => {
      try {
        const csv = await exportTransactionsToCSV(req.body || {});
        await bot.telegram.sendDocument(req.adminRecord.telegram_id, {
          source: Buffer.from(csv, 'utf-8'),
          filename: 'transactions_export.csv'
        }, { caption: "Tranzaksiyalar ro'yxati eksport qilindi" });
        res.json({ success: true, message: "Fayl bot orqali yuborildi!" });
      } catch (error) {
      next(error);
    }
  });

  admin.post('/export/admin-logs', async (req, res, next) => {
      try {
        const csv = await exportAdminLogsToCSV(req.body || {});
        await bot.telegram.sendDocument(req.adminRecord.telegram_id, {
          source: Buffer.from(csv, 'utf-8'),
          filename: 'admin_logs_export.csv'
        }, { caption: "Admin loglari ro'yxati eksport qilindi" });
        res.json({ success: true, message: "Fayl bot orqali yuborildi!" });
      } catch (error) {
      next(error);
    }
  });

  admin.get('/stats/dashboard', async (req, res, next) => {
    try {
      const { period = 'daily' } = req.query;
      const stats = await getDashboardStatistics(period);
      res.json(stats);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/stats/orders', async (req, res, next) => {
    try {
      const { period = 'daily' } = req.query;
      const stats = await getOrderStatistics(period);
      res.json(stats);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/stats/users', async (req, res, next) => {
    try {
      const { period = 'daily' } = req.query;
      const stats = await getUserStatistics(period);
      res.json(stats);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/stats/revenue', async (req, res, next) => {
    try {
      const { period = 'daily' } = req.query;
      const revenue = await getRevenueByDate(period);
      res.json(revenue);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/stats/deposits', async (req, res, next) => {
    try {
      const { period = 'daily' } = req.query;
      const stats = await getDepositStatistics(period);
      res.json(stats);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/stats/top-products', async (req, res, next) => {
    try {
      const { limit = 10 } = req.query;
      const products = await getTopProducts(Number(limit));
      res.json(products);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/referrals', async (req, res, next) => {
    try {
      const { limit = 100, offset = 0, status } = req.query;
      const referrals = await getAllReferrals({ limit: Number(limit), offset: Number(offset), status });
      res.json(referrals);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/referrals/leaderboard', async (req, res, next) => {
    try {
      const { limit = 10 } = req.query;
      const leaderboard = await getReferralLeaderboard(Number(limit));
      res.json(leaderboard);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/admins', async (_req, res, next) => {
    try {
      const admins = await db('admins').select('*');
      res.json(admins);
    } catch (error) {
      next(error);
    }
  });

  admin.post('/admins', async (req, res, next) => {
    try {
      const { identifier } = req.body;
      if (!identifier) {
        return res.status(400).json({ error: 'Identifier is required' });
      }

      console.log('Adding admin with identifier:', identifier);

      // Check if identifier is username or telegram ID
      let telegramId;
      if (identifier.startsWith('@')) {
        // Username - need to find user by username
        const user = await db('users').where('username', identifier.replace('@', '')).first();
        if (!user) {
          return res.status(404).json({ error: 'User not found with this username' });
        }
        telegramId = user.telegram_id;
        console.log('Found user by username:', { username: identifier, telegramId });
      } else if (isNaN(identifier)) {
        // Not a number, treat as username without @
        const user = await db('users').where('username', identifier).first();
        if (!user) {
          return res.status(404).json({ error: 'User not found with this username' });
        }
        telegramId = user.telegram_id;
        console.log('Found user by username (no @):', { username: identifier, telegramId });
      } else {
        // Telegram ID (number)
        telegramId = identifier;
        console.log('Using telegram ID directly:', telegramId);
      }

      // Check if already admin
      const existing = await db('admins').where({ telegram_id: String(telegramId) }).first();
      if (existing) {
        return res.status(400).json({ error: 'User is already an admin' });
      }

      // Add admin
      const [id] = await db('admins').insert({
        telegram_id: String(telegramId),
        added_by: req.adminRecord?.id || null,
        created_at: db.fn.now()
      });

      console.log('Admin added successfully:', { id, telegram_id: telegramId });
      res.status(201).json({ id, telegram_id: telegramId });
    } catch (error) {
      console.error('Error adding admin:', error);
      next(error);
    }
  });

  admin.delete('/admins/:telegram_id', async (req, res, next) => {
    try {
      const telegramId = req.params.telegram_id;
      
      // Prevent deleting main admin
      const mainAdminId = env.adminTelegramIds?.[0] || '5994390459';
      if (String(telegramId) === String(mainAdminId)) {
        return res.status(403).json({ error: 'Cannot delete main admin' });
      }
      
      // Check if admin exists
      const existing = await db('admins').where({ telegram_id: telegramId }).first();
      if (!existing) {
        return res.status(404).json({ error: 'Admin not found' });
      }

      // Delete admin
      await db('admins').where({ telegram_id: telegramId }).del();
      
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  // Fetch products from reseller API (for adding new products)
  admin.get('/api-products', async (req, res, next) => {
    try {
      const { category } = req.query;
      if (!category) return res.status(400).json({ error: 'category is required' });
      const apiProducts = await resellerClient.getProducts(category);
      // Mark which ones are already in our DB
      const existingProducts = await db('products').where({ category }).select('external_product_id');
      const existingIds = new Set(existingProducts.map(p => String(p.external_product_id)));
      const enriched = apiProducts.map(p => ({
        ...p,
        already_added: existingIds.has(String(p.external_id))
      }));
      res.json(enriched);
    } catch (error) {
      next(error);
    }
  });

  // Sync prices from API (reset prices to match API)
  admin.post('/products/sync-prices', async (req, res, next) => {
    try {
      const { category } = req.body;
      if (!category) return res.status(400).json({ error: 'category is required' });
      const apiProducts = await resellerClient.getProducts(category);
      const localProducts = await db('products').where({ category });
      let updated = 0;
      let skipped = 0;
      const details = [];

      for (const local of localProducts) {
        const apiMatch = apiProducts.find(ap => String(ap.external_id) === String(local.external_product_id));
        if (apiMatch && Number(apiMatch.price) !== Number(local.price)) {
          await db('products').where({ id: local.id }).update({
            price: apiMatch.price,
            updated_at: db.fn.now()
          });
          details.push({
            name: local.name,
            old_price: Number(local.price),
            new_price: Number(apiMatch.price)
          });
          updated++;
        } else {
          skipped++;
        }
      }

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'sync_prices',
        entityType: 'products',
        details: { category, updated, skipped },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json({ updated, skipped, total: localProducts.length, details });
    } catch (error) {
      next(error);
    }
  });

  admin.get('/products', async (req, res, next) => {
    try {
      res.json(await listAllProducts(req.query.category));
    } catch (error) {
      next(error);
    }
  });

  admin.get('/products/:id', async (req, res, next) => {
    try {
      const product = await db('products').where({ id: Number(req.params.id) }).first();
      if (!product) {
        return res.status(404).json({ error: 'Product not found' });
      }
      res.json(product);
    } catch (error) {
      next(error);
    }
  });

  admin.post('/products', async (req, res, next) => {
    try {
      const product = await upsertProduct(req.body, req.adminRecord?.id);
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'create',
        entityType: 'product',
        entityId: product.id,
        details: { name: product.name, category: product.category },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.status(201).json(product);
    } catch (error) {
      next(error);
    }
  });

  admin.put('/products/:id', async (req, res, next) => {
    try {
      const product = await upsertProduct({ ...req.body, id: Number(req.params.id) }, req.adminRecord?.id);
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'update',
        entityType: 'product',
        entityId: product.id,
        details: { name: product.name, category: product.category },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.json(product);
    } catch (error) {
      next(error);
    }
  });

  admin.delete('/products/:id', async (req, res, next) => {
    try {
      await db('products').where({ id: Number(req.params.id) }).del();
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'delete',
        entityType: 'product',
        entityId: Number(req.params.id),
        details: {},
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/products/:id/active', async (req, res, next) => {
    try {
      const { active } = req.body;
      const product = await setProductActive(Number(req.params.id), active, req.adminRecord?.id);

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'toggle_active',
        entityType: 'product',
        entityId: Number(req.params.id),
        details: { active },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(product);
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/products/:id/sort-order', async (req, res, next) => {
    try {
      const { sort_order } = req.body;
      const product = await setProductSortOrder(Number(req.params.id), sort_order);

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'update_sort_order',
        entityType: 'product',
        entityId: Number(req.params.id),
        details: { sort_order },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(product);
    } catch (error) {
      next(error);
    }
  });

  // Categories management
  admin.get('/categories', async (_req, res, next) => {
    try {
      res.json(await listCategories());
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/categories/:id/active', async (req, res, next) => {
    try {
      const { active } = req.body;
      const category = await setCategoryActive(req.params.id, active);

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'toggle_active',
        entityType: 'category',
        entityId: req.params.id,
        details: { active },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(category);
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/categories/:id/markup', async (req, res, next) => {
    try {
      const { markup_percent } = req.body;
      const category = await updateCategory(req.params.id, { markup_percent });

      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'update_markup',
        entityType: 'category',
        entityId: req.params.id,
        details: { markup_percent },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(category);
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/categories/:id/sort-order', async (req, res, next) => {
    try {
      const { sort_order } = req.body;
      const category = await setCategorySortOrder(req.params.id, sort_order);

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'update_sort_order',
        entityType: 'category',
        entityId: req.params.id,
        details: { sort_order },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(category);
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/categories/:id/icon-url', async (req, res, next) => {
    try {
      const { icon_url } = req.body;
      const category = await setCategoryIconUrl(req.params.id, icon_url);

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'update_icon_url',
        entityType: 'category',
        entityId: req.params.id,
        details: { icon_url },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(category);
    } catch (error) {
      next(error);
    }
  });

  admin.post('/categories/:id/upload-image', async (req, res, next) => {
    try {
      const { image_url } = req.body;
      const categoryImage = await setCategoryImage(req.params.id, image_url);

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'upload_category_image',
        entityType: 'category',
        entityId: req.params.id,
        details: { image_url },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(categoryImage);
    } catch (error) {
      next(error);
    }
  });

  admin.delete('/categories/:id/image', async (req, res, next) => {
    try {
      await deleteCategoryImage(req.params.id);

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'delete_category_image',
        entityType: 'category',
        entityId: req.params.id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  admin.post('/categories', async (req, res, next) => {
    try {
      const { id, name, icon, active, sort_order } = req.body;

      if (!id || !name) {
        return res.status(400).json({ error: 'ID and name are required' });
      }

      const category = await createCategory({ id, name, icon, active, sort_order });

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'create_category',
        entityType: 'category',
        entityId: id,
        details: { id, name, icon, active, sort_order },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(category);
    } catch (error) {
      next(error);
    }
  });

  admin.put('/categories/:id', async (req, res, next) => {
    try {
      const { name, icon, active, sort_order } = req.body;
      const category = await updateCategory(req.params.id, { name, icon, active, sort_order });

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'update_category',
        entityType: 'category',
        entityId: req.params.id,
        details: { name, icon, active, sort_order },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(category);
    } catch (error) {
      next(error);
    }
  });

  admin.delete('/categories/:id', async (req, res, next) => {
    try {
      await deleteCategory(req.params.id);

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'delete_category',
        entityType: 'category',
        entityId: req.params.id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  // Analytics endpoints
  admin.get('/analytics/dashboard', async (_req, res, next) => {
    try {
      res.json(await getDashboardStatistics('daily'));
    } catch (error) {
      next(error);
    }
  });

  admin.get('/analytics/revenue-chart', async (req, res, next) => {
    try {
      const days = parseInt(req.query.days) || 30;
      res.json(await getRevenueByDate(days > 30 ? 'monthly' : 'weekly'));
    } catch (error) {
      next(error);
    }
  });

  admin.get('/analytics/order-chart', async (req, res, next) => {
    try {
      const { getOrderChart } = await import('../services/analytics.js');
      const days = parseInt(req.query.days) || 30;
      res.json(await getOrderChart(days));
    } catch (error) {
      next(error);
    }
  });

  admin.get('/analytics/top-products', async (req, res, next) => {
    try {
      const limit = parseInt(req.query.limit) || 10;
      res.json(await getTopProducts(limit));
    } catch (error) {
      next(error);
    }
  });

  admin.get('/analytics/top-users', async (req, res, next) => {
    try {
      const { getTopUsers } = await import('../services/analytics.js');
      const limit = parseInt(req.query.limit) || 10;
      res.json(await getTopUsers(limit));
    } catch (error) {
      next(error);
    }
  });


  // ── Admin: Promos ──────────────────────────────────────────────────────────
  admin.get('/promos', async (req, res, next) => {
    try {
      const promos = await listPromos();
      res.json(promos);
    } catch (error) {
      next(error);
    }
  });

  admin.post('/promos', async (req, res, next) => {
    try {
      const { code, type, value, limit, expiry, description } = req.body;
      const promo = await createPromo({ code, type, value, limit, expiry, description });
      res.json(promo);
    } catch (error) {
      next(error);
    }
  });

  admin.put('/promos/:id/active', async (req, res, next) => {
    try {
      const { active } = req.body;
      await setPromoActive(Number(req.params.id), Boolean(active));
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  admin.delete('/promos/:id', async (req, res, next) => {
    try {
      await db('promos').where({ id: Number(req.params.id) }).delete();
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  // ── Admin: Broadcast ───────────────────────────────────────────────────────
  admin.get('/broadcast/count', async (req, res, next) => {
    try {
      const { segment } = req.query;
      const users = await getBroadcastSegment(segment || 'all');
      res.json({ count: users.length });
    } catch (error) {
      next(error);
    }
  });

  admin.post('/broadcast', async (req, res, next) => {
    try {
      const { segment, message } = req.body;
      if (!message || !message.trim()) {
        return res.status(400).json({ error: 'Message is required' });
      }
      const users = await getBroadcastSegment(segment || 'all');
      const result = await sendBroadcast(bot, users, message.trim());
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.use('/admin', admin);


  return router;
}

