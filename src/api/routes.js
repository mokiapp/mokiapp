import express from 'express';
import { db } from '../db/connection.js';
import { env, isConfiguredAdmin } from '../config/env.js';
import { requireAdminAccess, requireAdminApi, requireAdminWebApp, requireTelegramWebApp } from './auth.js';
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
import { createPromo, listPromos, redeemPromo, setPromoActive } from '../services/promos.js';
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
// import paymentRoutes from '../routes/payment.js'; // Disabled for now

export function createApiRouter(bot, upload) {
  const router = express.Router();

  // Apply general rate limiting to all API routes
  router.use(apiRateLimit);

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

  // Coindrop callback webhook
  router.post('/callbacks/coindrop', async (req, res, next) => {
    try {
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
      const { amount, transaction_id, status, provider } = req.body;
      
      if (status === 'success' || status === 'paid' || status === 'completed') {
        const deposit = await processAutoPayment(amount, transaction_id);
        
        if (deposit) {
          console.log(`Auto payment processed via ${provider} for deposit #${deposit.id}`);
          
          // Send notification to user via Telegram bot (if bot instance available)
          // This would require passing the bot instance to the router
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

  router.get('/products', cacheMiddleware({ ttl: 300, prefix: 'products' }), async (req, res, next) => {
    try {
      res.json(await listProducts(req.query.category, req.query.market, req.query.serverId));
    } catch (error) {
      next(error);
    }
  });

  router.get('/mlbb/markets', (_req, res) => {
    res.json(MLBB_MARKETS);
  });

  router.get('/categories', cacheMiddleware({ ttl: 600, prefix: 'categories' }), async (_req, res, next) => {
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

      // Allow Telegram API URLs and external HTTPS URLs
      if (!imageUrl.startsWith('https://')) {
        return res.status(403).json({ error: 'Only HTTPS URLs are allowed' });
      }

      // Fetch the image
      const response = await fetch(imageUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });
      
      if (!response.ok) {
        console.error('Failed to fetch image:', response.status, response.statusText);
        return res.status(response.status).json({ error: 'Failed to fetch image' });
      }

      // Set appropriate headers
      const contentType = response.headers.get('content-type');
      if (contentType) {
        res.setHeader('Content-Type', contentType);
      }
      res.setHeader('Cache-Control', 'public, max-age=3600'); // Cache for 1 hour
      res.setHeader('Access-Control-Allow-Origin', '*');

      // Stream the image
      const buffer = await response.arrayBuffer();
      res.send(Buffer.from(buffer));
    } catch (error) {
      console.error('Proxy image error:', error);
      next(error);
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

  router.get('/me/orders', requireTelegramWebApp, async (req, res, next) => {
    try {
      res.json(await listOrdersForUser(req.user.id, 30));
    } catch (error) {
      next(error);
    }
  });

  router.get('/me/transactions', requireTelegramWebApp, async (req, res, next) => {
    try {
      res.json(await listTransactions(req.user.id, 30));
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
  router.post('/deposits', paymentRateLimit, async (req, res, next) => {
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
      
      // For testing without auth, use a default user ID
      const userId = req.user?.id || 1;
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
      res.json(await redeemPromo(req.user.id, req.body.code));
    } catch (error) {
      next(error);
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

  // ——— Admin (Telegram WebApp or x-admin-token) ———
  const admin = express.Router();
  admin.use(requireAdminAccess);
  admin.use(adminRateLimit);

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

  admin.post('/deposits/:id/approve', async (req, res, next) => {
    try {
      const depositId = Number(req.params.id);
      console.log('=== DEPOSIT APPROVAL DEBUG ===');
      console.log('Deposit ID:', depositId);
      console.log('Admin ID:', req.adminRecord?.id);
      
      const deposit = await getDepositById(depositId);
      console.log('Deposit found:', deposit);
      
      if (!deposit)        return res.status(404).json({ error: 'Deposit not found' });
      
      if (deposit.status !== 'pending') {
        console.log('Deposit already processed, status:', deposit.status);
        return res.status(400).json({ error: `Deposit already ${deposit.status}` });
      }
      
      console.log('Updating deposit status to paid...');
      const updated = await updateDepositStatus(depositId, 'paid', { adminId: req.adminRecord?.id });
      console.log('Deposit updated:', updated);
      
      console.log('Adding balance to user...');
      await updateUserBalance(deposit.user_id, deposit.amount);
      console.log('Balance updated');
      
      console.log('Creating transaction record...');
      await db('transactions').insert({
        user_id: deposit.user_id,
        type: 'deposit',
        amount: deposit.amount,
        status: 'completed',
        description: `Deposit #${depositId} approved by admin`,
        created_at: new Date(),
        updated_at: new Date()
      });
      console.log('Transaction created');
      
      console.log('Logging admin action...');
      await logAdminAction(req.adminRecord?.id, 'approve_deposit', `Approved deposit #${depositId} for ${deposit.amount}`);
      console.log('Admin action logged');
      
      console.log('=== APPROVAL COMPLETED ===');
      res.json({ success: true, deposit: updated });
    } catch (error) {
      console.error('=== APPROVAL ERROR ===');
      console.error('Error:', error);
      next(error);
    }
  });

  admin.post('/deposits/:id/reject', async (req, res, next) => {
    try {
      const { reason } = req.body;
      const depositId = Number(req.params.id);
      
      const updated = await updateDepositStatus(depositId, 'cancelled', {
        adminId: req.adminRecord?.id,
        cancelReason: reason
      });
      
      // Log admin action
      await logAdminAction(req.adminRecord?.id, 'reject_deposit', `Rejected deposit #${depositId}: ${reason}`);
      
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
      const { name, cardNumber, cardHolder, bankName, active, sortOrder } = req.body;
      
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
      const { name, cardNumber, cardHolder, bankName, active, sortOrder } = req.body;
      
      const updateData = {
        updated_at: new Date()
      };
      
      if (name !== undefined) updateData.name = name;
      if (cardNumber !== undefined) updateData.card_number = cardNumber;
      if (cardHolder !== undefined) updateData.card_holder = cardHolder;
      if (bankName !== undefined) updateData.bank_name = bankName;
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
      res.json(methods);
    } catch (error) {
      next(error);
    }
  });

  admin.post('/payment-methods', async (req, res, next) => {
    try {
      const method = await createPaymentMethod(req.body, req.adminRecord?.id);
      
      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'create',
        entityType: 'payment_method',
        entityId: method.id,
        details: { name: method.name },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      res.status(201).json(method);
    } catch (error) {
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

  admin.get('/export/orders', async (req, res, next) => {
    try {
      const { status, startDate, endDate } = req.query;
      const csv = await exportOrdersToCSV({ status, startDate, endDate });
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=orders.csv');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/export/users', async (req, res, next) => {
    try {
      const { bannedOnly } = req.query;
      const csv = await exportUsersToCSV({ bannedOnly: bannedOnly === 'true' });
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=users.csv');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/export/transactions', async (req, res, next) => {
    try {
      const { type, status, startDate, endDate } = req.query;
      const csv = await exportTransactionsToCSV({ type, status, startDate, endDate });
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=transactions.csv');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/export/admin-logs', async (req, res, next) => {
    try {
      const { adminId, action, startDate, endDate } = req.query;
      const csv = await exportAdminLogsToCSV({
        adminId: adminId ? Number(adminId) : null,
        action,
        startDate,
        endDate
      });
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=admin-logs.csv');
      res.send(csv);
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
      const days = parseInt(req.query.days) || 30;
      res.json(await getRevenueByDate(days > 30 ? 'monthly' : 'weekly'));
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
      const limit = parseInt(req.query.limit) || 10;
      res.json(await getTopProducts(limit));
    } catch (error) {
      next(error);
    }
  });

  // Order management endpoints
  admin.get('/orders', async (req, res, next) => {
    try {
      const filters = {
        status: req.query.status,
        userId: req.query.userId ? Number(req.query.userId) : null,
        category: req.query.category,
        startDate: req.query.startDate,
        endDate: req.query.endDate
      };
      const limit = parseInt(req.query.limit) || 50;
      const offset = parseInt(req.query.offset) || 0;
      res.json(await listOrders(filters, limit, offset));
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/orders/:id/status', async (req, res, next) => {
    try {
      const { status } = req.body;
      const order = await updateOrderStatus(Number(req.params.id), status, req.adminRecord?.id);

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'update_order_status',
        entityType: 'order',
        entityId: req.params.id,
        details: { status },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(order);
    } catch (error) {
      next(error);
    }
  });

  admin.post('/orders/:id/refund', async (req, res, next) => {
    try {
      const { reason } = req.body;
      const order = await refundOrder(Number(req.params.id), reason, req.adminRecord?.id);

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'refund_order',
        entityType: 'order',
        entityId: req.params.id,
        details: { reason },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(order);
    } catch (error) {
      next(error);
    }
  });

  // User management endpoints
  admin.get('/users', async (req, res, next) => {
    try {
      const filters = {
        bannedOnly: req.query.bannedOnly === 'true',
        activeOnly: req.query.activeOnly === 'true'
      };
      const limit = parseInt(req.query.limit) || 100;
      const offset = parseInt(req.query.offset) || 0;
      res.json(await getUsers(filters, limit, offset));
    } catch (error) {
      next(error);
    }
  });

  admin.get('/users/search', async (req, res, next) => {
    try {
      const query = req.query.q;
      const limit = parseInt(req.query.limit) || 20;
      const filters = {
        status: req.query.status,
        minBalance: req.query.minBalance,
        maxBalance: req.query.maxBalance,
        startDate: req.query.startDate,
        endDate: req.query.endDate
      };
      res.json(await searchUsers(query, filters, limit));
    } catch (error) {
      next(error);
    }
  });

  admin.get('/users/:id', async (req, res, next) => {
    try {
      const user = await getUserById(Number(req.params.id));
      if (!user) return res.status(404).json({ error: 'User not found' });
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
        action: 'ban_user',
        entityType: 'user',
        entityId: req.params.id,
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
        action: 'unban_user',
        entityType: 'user',
        entityId: req.params.id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(user);
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/users/:id/balance', async (req, res, next) => {
    try {
      const { amount, reason } = req.body;
      const user = await updateUserBalance(Number(req.params.id), Number(amount), reason, req.adminRecord?.id);

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'update_balance',
        entityType: 'user',
        entityId: req.params.id,
        details: { amount, reason },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json(user);
    } catch (error) {
      next(error);
    }
  });

  // Bulk operations
  admin.post('/users/bulk-ban', async (req, res, next) => {
    try {
      const { userIds, reason } = req.body;
      if (!Array.isArray(userIds) || userIds.length === 0) {
        return res.status(400).json({ error: 'userIds array required' });
      }

      const results = await Promise.allSettled(
        userIds.map(userId => banUser(Number(userId), reason || 'Bulk ban', req.adminRecord?.id))
      );

      const successful = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'bulk_ban',
        entityType: 'user',
        entityId: null,
        details: { userIds, reason, successful, failed },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json({ successful, failed, total: userIds.length });
    } catch (error) {
      next(error);
    }
  });

  admin.post('/users/bulk-unban', async (req, res, next) => {
    try {
      const { userIds } = req.body;
      if (!Array.isArray(userIds) || userIds.length === 0) {
        return res.status(400).json({ error: 'userIds array required' });
      }

      const results = await Promise.allSettled(
        userIds.map(userId => unbanUser(Number(userId), req.adminRecord?.id))
      );

      const successful = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'bulk_unban',
        entityType: 'user',
        entityId: null,
        details: { userIds, successful, failed },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json({ successful, failed, total: userIds.length });
    } catch (error) {
      next(error);
    }
  });

  admin.post('/users/bulk-delete', async (req, res, next) => {
    try {
      const { userIds } = req.body;
      if (!Array.isArray(userIds) || userIds.length === 0) {
        return res.status(400).json({ error: 'userIds array required' });
      }

      const results = await Promise.allSettled(
        userIds.map(async (userId) => {
          await db('users').where({ id: Number(userId) }).del();
          return { id: userId, deleted: true };
        })
      );

      const successful = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;

      // Log the action
      await logAdminAction({
        adminId: req.adminRecord?.id,
        action: 'bulk_delete',
        entityType: 'user',
        entityId: null,
        details: { userIds, successful, failed },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json({ successful, failed, total: userIds.length });
    } catch (error) {
      next(error);
    }
  });

  // User activity endpoints
  admin.get('/activity', async (req, res, next) => {
    try {
      const filters = {
        userId: req.query.userId ? Number(req.query.userId) : null,
        action: req.query.action,
        startDate: req.query.startDate,
        endDate: req.query.endDate
      };
      const limit = parseInt(req.query.limit) || 100;
      const offset = parseInt(req.query.offset) || 0;
      res.json(await getAllUserActivity(filters, limit, offset));
    } catch (error) {
      next(error);
    }
  });

  admin.get('/activity/stats', async (req, res, next) => {
    try {
      const userId = req.query.userId ? Number(req.query.userId) : null;
      res.json(await getActivityStats(userId));
    } catch (error) {
      next(error);
    }
  });

  // Export endpoints
  admin.get('/export/orders', async (req, res, next) => {
    try {
      const filters = {
        status: req.query.status,
        startDate: req.query.startDate,
        endDate: req.query.endDate
      };
      const csv = await exportOrdersToCSV(filters);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=orders.csv');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/export/users', async (req, res, next) => {
    try {
      const filters = {
        bannedOnly: req.query.bannedOnly === 'true'
      };
      const csv = await exportUsersToCSV(filters);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=users.csv');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/export/transactions', async (req, res, next) => {
    try {
      const filters = {
        type: req.query.type,
        status: req.query.status,
        startDate: req.query.startDate,
        endDate: req.query.endDate
      };
      const csv = await exportTransactionsToCSV(filters);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=transactions.csv');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });

  admin.get('/export/admin-logs', async (req, res, next) => {
    try {
      const filters = {
        adminId: req.query.adminId ? Number(req.query.adminId) : null,
        action: req.query.action,
        startDate: req.query.startDate,
        endDate: req.query.endDate
      };
      const csv = await exportAdminLogsToCSV(filters);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=admin-logs.csv');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });

  // Role management endpoints
  admin.get('/roles', async (req, res, next) => {
    try {
      res.json(await getAllRoles());
    } catch (error) {
      next(error);
    }
  });

  admin.get('/roles/:id', async (req, res, next) => {
    try {
      const role = await getRoleById(Number(req.params.id));
      if (!role) return res.status(404).json({ error: 'Role not found' });
      res.json(role);
    } catch (error) {
      next(error);
    }
  });

  admin.post('/roles', async (req, res, next) => {
    try {
      const role = await createRole(req.body);
      res.status(201).json(role);
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/roles/:id', async (req, res, next) => {
    try {
      const role = await updateRole(Number(req.params.id), req.body);
      if (!role) return res.status(404).json({ error: 'Role not found' });
      res.json(role);
    } catch (error) {
      next(error);
    }
  });

  admin.delete('/roles/:id', async (req, res, next) => {
    try {
      await deleteRole(Number(req.params.id));
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  // Admin role assignment endpoints
  admin.get('/admins/:id/roles', async (req, res, next) => {
    try {
      res.json(await getAdminRoles(Number(req.params.id)));
    } catch (error) {
      next(error);
    }
  });

  admin.post('/admins/:id/roles', async (req, res, next) => {
    try {
      const { roleId } = req.body;
      const assignment = await assignRoleToAdmin(Number(req.params.id), Number(roleId));
      res.status(201).json(assignment);
    } catch (error) {
      next(error);
    }
  });

  admin.delete('/admins/:id/roles/:roleId', async (req, res, next) => {
    try {
      await removeRoleFromAdmin(Number(req.params.id), Number(req.params.roleId));
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  admin.get('/admins/:id/permissions', async (req, res, next) => {
    try {
      res.json(await getAdminPermissions(Number(req.params.id)));
    } catch (error) {
      next(error);
    }
  });

  admin.get('/promos', async (_req, res, next) => {
    try {
      res.json(await listPromos(100));
    } catch (error) {
      next(error);
    }
  });

  admin.post('/products', async (req, res, next) => {
    try {
      res.status(201).json(await upsertProduct(req.body));
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/products/:id', async (req, res, next) => {
    try {
      res.json(await upsertProduct({ ...req.body, id: Number(req.params.id) }));
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/products/:id/active', async (req, res, next) => {
    try {
      res.json(await setProductActive(Number(req.params.id), req.body.active));
    } catch (error) {
      next(error);
    }
  });

  admin.post('/promos', async (req, res, next) => {
    try {
      res.status(201).json(await createPromo({ ...req.body, createdBy: req.adminRecord?.id || null }));
    } catch (error) {
      next(error);
    }
  });

  admin.patch('/promos/:id/active', async (req, res, next) => {
    try {
      res.json(await setPromoActive(Number(req.params.id), req.body.active));
    } catch (error) {
      next(error);
    }
  });

  admin.post('/broadcast', async (req, res, next) => {
    try {
      const users = await db('users').select('telegram_id');
      let sent = 0;
      for (const user of users) {
        try {
          await bot.telegram.sendMessage(user.telegram_id, req.body.message);
          sent += 1;
        } catch {
          // User may have blocked the bot.
        }
      }
      res.json({ sent });
    } catch (error) {
      next(error);
    }
  });

  admin.get('/start-config', async (_req, res, next) => {
    try {
      const config = await db('start_config').first();
      if (!config) {
        return res.json({});
      }
      // Return only the fields we need to avoid circular references
      res.json({
        id: config.id,
        image_url: config.image_url,
        welcome_text: config.welcome_text,
        channel_url: config.channel_url,
        channel_button_text: config.channel_button_text,
        primary_button_text: config.primary_button_text,
        updated_at: config.updated_at
      });
    } catch (error) {
      next(error);
    }
  });

  // Public endpoint for start config (no auth required for reading)
  router.get('/start-config', async (_req, res, next) => {
    try {
      const config = await db('start_config').first();
      if (!config) {
        return res.json({});
      }
      res.json({
        id: config.id,
        image_url: config.image_url,
        welcome_text: config.welcome_text,
        channel_url: config.channel_url,
        channel_button_text: config.channel_button_text,
        primary_button_text: config.primary_button_text,
        updated_at: config.updated_at
      });
    } catch (error) {
      next(error);
    }
  });

  admin.put('/start-config', async (req, res, next) => {
    try {
      const { image_url, welcome_text, channel_url, channel_button_text, primary_button_text } = req.body;
      
      const updateData = {
        updated_at: db.fn.now()
      };
      
      if (image_url !== undefined) updateData.image_url = image_url;
      if (welcome_text !== undefined) updateData.welcome_text = welcome_text;
      if (channel_url !== undefined) updateData.channel_url = channel_url;
      if (channel_button_text !== undefined) updateData.channel_button_text = channel_button_text;
      if (primary_button_text !== undefined) updateData.primary_button_text = primary_button_text;
      
      if (req.adminRecord?.id) {
        updateData.updated_by = req.adminRecord.id;
      }
      
      const existing = await db('start_config').first();
      if (existing) {
        await db('start_config').where({ id: existing.id }).update(updateData);
        res.json({ 
          id: existing.id, 
          image_url: updateData.image_url,
          welcome_text: updateData.welcome_text,
          channel_url: updateData.channel_url,
          channel_button_text: updateData.channel_button_text,
          primary_button_text: updateData.primary_button_text
        });
      } else {
        const [id] = await db('start_config').insert({
          ...updateData,
          welcome_text: welcome_text || 'Welcome to Byzen.\nBuy products quickly and conveniently through our Mini App.',
          channel_button_text: channel_button_text || '📢 Yangiliklar kanali',
          primary_button_text: primary_button_text || '🛍 Xaridni boshlash'
        });
        res.json({ 
          id, 
          image_url: updateData.image_url,
          welcome_text: updateData.welcome_text,
          channel_url: updateData.channel_url,
          channel_button_text: updateData.channel_button_text,
          primary_button_text: updateData.primary_button_text
        });
      }
    } catch (error) {
      next(error);
    }
  });

  admin.post('/start-config/upload', upload.single('image'), async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No image file provided' });
      }

      // Generate public URL
      const publicUrl = `${env.publicUrl.replace(/\/$/, '')}/uploads/${req.file.filename}`;

      res.json({ url: publicUrl });
    } catch (error) {
      next(error);
    }
  });

  router.use('/admin', admin);

  // Legacy token-only paths (optional external tools)
  router.get('/admin/users', requireAdminApi, async (_req, res, next) => {
    try {
      res.json(await listUsers(200));
    } catch (error) {
      next(error);
    }
  });

  // Payment routes (disabled for now - using manual deposit system)
  // router.use('/topup', paymentRoutes);

  return router;
}
