import { db } from '../db/connection.js';
import { cacheGet, cacheSet, generateCacheKey } from '../config/redis.js';

/**
 * Get order statistics
 * @param {string} period - 'daily', 'weekly', 'monthly'
 * @returns {Promise<Object>} Order statistics
 */
export async function getOrderStatistics(period = 'daily') {
  const cacheKey = generateCacheKey('stats_orders', period);
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;

  let dateCondition;
  const now = new Date();
  
  switch (period) {
    case 'daily':
      dateCondition = db.raw('DATE(created_at) = DATE(?)', [now]);
      break;
    case 'weekly':
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      dateCondition = db.raw('created_at >= ?', [weekAgo]);
      break;
    case 'monthly':
      const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      dateCondition = db.raw('created_at >= ?', [monthAgo]);
      break;
    default:
      dateCondition = db.raw('DATE(created_at) = DATE(?)', [now]);
  }
  
  const totalOrders = await db('orders').where(dateCondition).count('* as count').first();
  const completedOrders = await db('orders').where(dateCondition).where('status', 'completed').count('* as count').first();
  const failedOrders = await db('orders').where(dateCondition).where('status', 'failed').count('* as count').first();
  const cancelledOrders = await db('orders').where(dateCondition).where('status', 'cancelled').count('* as count').first();
  const pendingOrders = await db('orders').where(dateCondition).where('status', 'pending').count('* as count').first();
  
  const totalRevenue = await db('orders')
    .where(dateCondition)
    .where('status', 'completed')
    .sum('amount as total')
    .first();
  
  const result = {
    total: totalOrders.count || 0,
    completed: completedOrders.count || 0,
    failed: failedOrders.count || 0,
    cancelled: cancelledOrders.count || 0,
    pending: pendingOrders.count || 0,
    revenue: totalRevenue.total || 0
  };

  await cacheSet(cacheKey, result, 60);
  return result;
}

/**
 * Get user statistics
 * @param {string} period - 'daily', 'weekly', 'monthly'
 * @returns {Promise<Object>} User statistics
 */
export async function getUserStatistics(period = 'daily') {
  const cacheKey = generateCacheKey('stats_users', period);
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;

  let dateCondition;
  const now = new Date();
  
  switch (period) {
    case 'daily':
      dateCondition = db.raw('DATE(created_at) = DATE(?)', [now]);
      break;
    case 'weekly':
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      dateCondition = db.raw('created_at >= ?', [weekAgo]);
      break;
    case 'monthly':
      const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      dateCondition = db.raw('created_at >= ?', [monthAgo]);
      break;
    default:
      dateCondition = db.raw('DATE(created_at) = DATE(?)', [now]);
  }
  
  const newUsers = await db('users').where(dateCondition).count('* as count').first();
  const totalUsers = await db('users').count('* as count').first();
  const bannedUsers = await db('users').where('banned', true).count('* as count').first();
  const activeUsers = await db('users').where('last_seen_at', '>=', new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)).count('* as count').first();
  
  const result = {
    new: newUsers.count || 0,
    total: totalUsers.count || 0,
    banned: bannedUsers.count || 0,
    active: activeUsers.count || 0
  };

  await cacheSet(cacheKey, result, 60);
  return result;
}

/**
 * Get revenue statistics by date
 * @param {string} period - 'daily', 'weekly', 'monthly'
 * @returns {Promise<Array>} Revenue data by date
 */
export async function getRevenueByDate(period = 'daily') {
  const cacheKey = generateCacheKey('stats_revenue', period);
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;

  let days;
  let dateFormat;
  
  switch (period) {
    case 'daily':
      days = 7;
      dateFormat = 'YYYY-MM-DD';
      break;
    case 'weekly':
      days = 30;
      dateFormat = 'YYYY-MM-DD';
      break;
    case 'monthly':
      days = 365;
      dateFormat = 'YYYY-MM';
      break;
    default:
      days = 7;
      dateFormat = 'YYYY-MM-DD';
  }
  
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const clientName = String(db.client?.config?.client || '').toLowerCase();
  const isSqlite = clientName.includes('sqlite');
  const sqliteFormat = dateFormat === 'YYYY-MM' ? '%Y-%m' : '%Y-%m-%d';
  const dateExpr = isSqlite
    ? `strftime('${sqliteFormat}', created_at)`
    : `to_char(created_at, '${dateFormat}')`;
  
  const revenue = await db('orders')
    .select(db.raw(`${dateExpr} as date`))
    .select(db.raw('SUM(amount) as revenue'))
    .select(db.raw('COUNT(*) as orders'))
    .whereIn('status', ['completed', 'success'])
    .where('created_at', '>=', startDate)
    .groupByRaw(dateExpr)
    .orderByRaw(`${dateExpr} ASC`);
  
  await cacheSet(cacheKey, revenue, 300);
  return revenue;
}

/**
 * Get top products by sales
 * @param {number} limit - Number of top products
 * @returns {Promise<Array>} Top products
 */
export async function getTopProducts(limit = 10) {
  const cacheKey = generateCacheKey('stats_top_products', limit);
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;

  const products = await db('orders')
    .select(
      'products.id',
      'products.name',
      'products.category',
      db.raw('COUNT(orders.id) as sales'),
      db.raw('SUM(orders.amount) as revenue')
    )
    .leftJoin('products', 'orders.product_id', 'products.id')
    .where('orders.status', 'completed')
    .groupBy('products.id', 'products.name', 'products.category')
    .orderByRaw('COUNT(orders.id) DESC')
    .limit(limit);
  
  await cacheSet(cacheKey, products, 300);
  return products;
}

/**
 * Get deposit statistics
 * @param {string} period - 'daily', 'weekly', 'monthly'
 * @returns {Promise<Object>} Deposit statistics
 */
export async function getDepositStatistics(period = 'daily') {
  let dateCondition;
  const now = new Date();
  
  switch (period) {
    case 'daily':
      dateCondition = db.raw('DATE(created_at) = DATE(?)', [now]);
      break;
    case 'weekly':
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      dateCondition = db.raw('created_at >= ?', [weekAgo]);
      break;
    case 'monthly':
      const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      dateCondition = db.raw('created_at >= ?', [monthAgo]);
      break;
    default:
      dateCondition = db.raw('DATE(created_at) = DATE(?)', [now]);
  }
  
  const totalDeposits = await db('deposits').where(dateCondition).count('* as count').first();
  const approvedDeposits = await db('deposits').where(dateCondition).where('status', 'approved').count('* as count').first();
  const pendingDeposits = await db('deposits').where(dateCondition).where('status', 'pending').count('* as count').first();
  const rejectedDeposits = await db('deposits').where(dateCondition).where('status', 'rejected').count('* as count').first();
  
  const totalDepositAmount = await db('deposits')
    .where(dateCondition)
    .where('status', 'approved')
    .sum('amount as total')
    .first();
  
  return {
    total: totalDeposits.count || 0,
    approved: approvedDeposits.count || 0,
    pending: pendingDeposits.count || 0,
    rejected: rejectedDeposits.count || 0,
    amount: totalDepositAmount.total || 0
  };
}

/**
 * Get overall dashboard statistics
 * @param {string} period - 'daily', 'weekly', 'monthly'
 * @returns {Promise<Object>} Dashboard statistics
 */
export async function getDashboardStatistics(period = 'daily') {
  const [orders, users, revenue, deposits, topProducts] = await Promise.all([
    getOrderStatistics(period),
    getUserStatistics(period),
    getRevenueByDate(period),
    getDepositStatistics(period),
    getTopProducts(5)
  ]);
  
  return {
    orders,
    users,
    revenue,
    deposits,
    topProducts
  };
}
