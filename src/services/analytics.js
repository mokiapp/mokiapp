import { db } from '../db/connection.js';

export async function getDashboardStats() {
  const userCount = await db('users').count({ total: '*' }).first();
  const orderCount = await db('orders').count({ total: '*' }).first();
  const pendingOrders = await db('orders').where({ status: 'pending' }).count({ total: '*' }).first();
  const successOrders = await db('orders').where({ status: 'success' }).count({ total: '*' }).first();
  const failedOrders = await db('orders').where({ status: 'failed' }).count({ total: '*' }).first();
  const depositCount = await db('transactions').where({ type: 'deposit', status: 'success' }).count({ total: '*' }).first();
  const pendingDeposits = await db('transactions').where({ type: 'deposit', status: 'pending' }).count({ total: '*' }).first();
  const totalRevenue = await db('orders').where({ status: 'success' }).sum('amount as total').first();
  const totalDeposits = await db('transactions').where({ type: 'deposit', status: 'success' }).sum('amount as total').first();
  
  // Today's stats
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayOrders = await db('orders').where('created_at', '>=', today).count({ total: '*' }).first();
  const todayRevenue = await db('orders').where('created_at', '>=', today).where({ status: 'success' }).sum('amount as total').first();
  const todayDeposits = await db('transactions').where('created_at', '>=', today).where({ type: 'deposit', status: 'success' }).sum('amount as total').first();

  return {
    users: userCount.total || 0,
    orders: {
      total: orderCount.total || 0,
      pending: pendingOrders.total || 0,
      success: successOrders.total || 0,
      failed: failedOrders.total || 0,
      today: todayOrders.total || 0
    },
    deposits: {
      total: depositCount.total || 0,
      pending: pendingDeposits.total || 0,
      totalAmount: totalDeposits.total || 0,
      todayAmount: todayDeposits.total || 0
    },
    revenue: {
      total: totalRevenue.total || 0,
      today: todayRevenue.total || 0
    }
  };
}

export async function getRevenueChart(days = 30) {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  startDate.setHours(0, 0, 0, 0);

  const orders = await db('orders')
    .select(db.raw('DATE(created_at) as date'), db.raw('SUM(amount) as revenue'), db.raw('COUNT(*) as count'))
    .where('created_at', '>=', startDate)
    .where({ status: 'success' })
    .groupBy(db.raw('DATE(created_at)'))
    .orderBy('date');

  return orders.map(order => ({
    date: order.date,
    revenue: Number(order.revenue) || 0,
    count: Number(order.count) || 0
  }));
}

export async function getOrderChart(days = 30) {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  startDate.setHours(0, 0, 0, 0);

  const orders = await db('orders')
    .select(db.raw('DATE(created_at) as date'), db.raw('COUNT(*) as count'))
    .where('created_at', '>=', startDate)
    .groupBy(db.raw('DATE(created_at)'))
    .orderBy('date');

  return orders.map(order => ({
    date: order.date,
    count: Number(order.count) || 0
  }));
}

export async function getTopProducts(limit = 10) {
  const products = await db('orders')
    .join('products', 'orders.product_id', 'products.id')
    .select('products.name', 'products.category', db.raw('COUNT(*) as count'), db.raw('SUM(orders.amount) as revenue'))
    .where('orders.status', 'success')
    .groupBy('products.id', 'products.name', 'products.category')
    .orderBy('count', 'desc')
    .limit(limit);

  return products.map(p => ({
    name: p.name,
    category: p.category,
    count: Number(p.count) || 0,
    revenue: Number(p.revenue) || 0
  }));
}

export async function getTopUsers(limit = 10) {
  const users = await db('orders')
    .join('users', 'orders.user_id', 'users.id')
    .select('users.username', 'users.telegram_id', db.raw('COUNT(*) as count'), db.raw('SUM(orders.amount) as spent'))
    .where('orders.status', 'success')
    .groupBy('users.id', 'users.username', 'users.telegram_id')
    .orderBy('spent', 'desc')
    .limit(limit);

  return users.map(u => ({
    username: u.username || u.telegram_id,
    count: Number(u.count) || 0,
    spent: Number(u.spent) || 0
  }));
}
