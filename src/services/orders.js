import { nanoid } from 'nanoid';
import { db } from '../db/connection.js';
import { env } from '../config/env.js';
import { getProduct } from './products.js';
import { notifyAdminsAboutNewOrder, notifyUserAboutOrderStatus } from './notifications.js';
import { validatePromoForOrder } from './promos.js';
import { resellerClient } from './resellerClient.js';
import { cacheDelete, generateCacheKey } from '../config/redis.js';

const finalStatuses = new Set(['success', 'failed']);

function normalizeStatus(status) {
  const value = String(status || '').toLowerCase();
  if (['success', 'completed', 'done'].includes(value)) return 'success';
  if (['failed', 'error', 'cancelled', 'canceled'].includes(value)) return 'failed';
  if (['processing', 'in_progress'].includes(value)) return 'processing';
  return 'pending';
}

export async function createOrder({ userId, productId, target, market, region, promoCode }) {
  const product = await getProduct(productId);
  if (!product) throw new Error('Product not found');

  const publicId = `BZ-${nanoid(10).toUpperCase()}`;
  const baseAmount = Number(product.price);
  let discountAmount = 0;
  let validPromo = null;

  if (promoCode) {
    const promoResult = await validatePromoForOrder(promoCode, baseAmount);
    if (promoResult.promo.type === 'discount') {
      discountAmount = promoResult.discountAmount;
      validPromo = promoResult.promo;
    }
  }

  const finalAmount = Math.max(0, baseAmount - discountAmount);

  const order = await db.transaction(async (trx) => {
    const user = await trx('users').where({ id: userId }).first();
    if (!user) throw new Error('User not found');
    if (Number(user.balance) < finalAmount) throw new Error('Insufficient balance');

    if (finalAmount > 0) {
      const updatedRows = await trx('users')
        .where({ id: userId })
        .andWhere('balance', '>=', finalAmount)
        .decrement('balance', finalAmount)
        .update({ updated_at: trx.fn.now() });

      if (updatedRows === 0) {
        throw new Error('Insufficient balance or concurrent transaction');
      }
    }

    if (validPromo) {
      const existing = await trx('promo_redemptions').where({ promo_code_id: validPromo.id, user_id: userId }).first();
      if (existing) throw new Error('Promo kod allaqachon ishlatilgan');

      await trx('promo_redemptions').insert({
        promo_code_id: validPromo.id,
        user_id: userId,
        amount: discountAmount
      }).returning('*');
      await trx('promo_codes').where({ id: validPromo.id }).increment('redeemed_count', 1);
    }

    const [orderId] = await trx('orders').insert({
      public_id: publicId,
      user_id: userId,
      product_id: product.id,
      quantity: 1,
      amount: finalAmount,
      discount_amount: discountAmount,
      promo_code: validPromo ? validPromo.code : null,
      currency: product.currency || env.currency,
      status: 'pending',
      target_user_id: target.playerId || target.telegramUsername || null,
      target_server_id: target.serverId || null,
      meta_json: JSON.stringify({ ...target, market: market || product.market || null, region: region || null }).returning('*')
    });

    if (finalAmount > 0) {
      await trx('transactions').insert({
        user_id: userId,
        type: 'purchase',
        amount: -finalAmount,
        currency: product.currency || env.currency,
        status: 'success',
        provider: 'wallet',
        reference: publicId,
        meta_json: JSON.stringify({ productId: product.id, discountAmount, promoCode: validPromo ? validPromo.code : null }).returning('*')
      });
    }

    return trx('orders').where({ id: orderId }).first();
  });

  // Notify admins about new order
  try {
    await notifyAdminsAboutNewOrder(order, product);
  } catch (error) {
    console.error('Failed to notify admins about new order:', error);
  }

  try {
    const result = await resellerClient.submitOrder({ order, product, target });
    const status = normalizeStatus(result.status);
    await db('orders').where({ id: order.id }).update({
      status,
      reseller_tx_id: result.transactionId,
      updated_at: db.fn.now()
    });
    return db('orders').where({ id: order.id }).first();
  } catch (error) {
    await db.transaction(async (trx) => {
      await trx('orders').where({ id: order.id }).update({
        status: 'failed',
        error_message: error.message,
        updated_at: trx.fn.now()
      });
      if (finalAmount > 0) {
        await trx('users').where({ id: userId }).increment('balance', finalAmount).update({ updated_at: trx.fn.now() });
        await trx('transactions').insert({
          user_id: userId,
          type: 'refund',
          amount: finalAmount,
          currency: product.currency || env.currency,
          status: 'success',
          provider: 'wallet',
          reference: `REFUND-${publicId}`,
          meta_json: JSON.stringify({ orderId: order.id, reason: error.message })
        });
      }
    });
    throw error;
  }
}

export async function syncOrderStatus(orderId) {
  const order = await db('orders').where({ id: orderId }).first();
  if (!order || !order.reseller_tx_id || finalStatuses.has(order.status)) return order;
  const product = await db('products').where({ id: order.product_id }).first();

  const result = await resellerClient.getOrderStatus(order.reseller_tx_id, product?.category);
  const status = normalizeStatus(result.status);
  
  if (status !== order.status) {
    await db('orders').where({ id: order.id }).update({
      status,
      error_message: status === 'failed' ? JSON.stringify(result.raw || {}) : order.error_message,
      updated_at: db.fn.now()
    });
    
    const updatedOrder = await db('orders').where({ id: order.id }).first();
    const user = await db('users').where({ id: order.user_id }).first();
    if (user && user.telegram_id) {
      await notifyUserAboutOrderStatus(user.telegram_id, updatedOrder, product);
    }
    return updatedOrder;
  }
  
  return order;
}

export async function syncOpenOrders(limit = 50) {
  const rows = await db('orders')
    .whereIn('status', ['pending', 'processing'])
    .whereNotNull('reseller_tx_id')
    .orderBy('created_at', 'asc')
    .limit(limit);

  for (const order of rows) {
    await syncOrderStatus(order.id);
  }
}

export async function listOrdersForUser(userId, limit = 10) {
  return db('orders')
    .join('products', 'orders.product_id', 'products.id')
    .select('orders.*', 'products.name as product_name')
    .where('orders.user_id', userId)
    .orderBy('orders.created_at', 'desc')
    .limit(limit);
}

export async function listOrders(filters = {}, limit = 50, offset = 0) {
  let query = db('orders')
    .join('users', 'orders.user_id', 'users.id')
    .join('products', 'orders.product_id', 'products.id')
    .select('orders.*', 'users.username', 'users.telegram_id', 'products.name as product_name', 'products.category')
    .orderBy('orders.created_at', 'desc')
    .limit(limit)
    .offset(offset);

  if (filters.status) {
    query = query.where('orders.status', filters.status);
  }
  if (filters.userId) {
    query = query.where('orders.user_id', filters.userId);
  }
  if (filters.category) {
    query = query.where('products.category', filters.category);
  }
  if (filters.startDate) {
    query = query.where('orders.created_at', '>=', filters.startDate);
  }
  if (filters.endDate) {
    query = query.where('orders.created_at', '<=', filters.endDate);
  }

  return query;
}

export async function updateOrderStatus(orderId, status, adminId = null) {
  const order = await db('orders').where({ id: orderId }).first();
  if (!order) throw new Error('Order not found');

  const normalizedStatus = normalizeStatus(status);
  await db('orders').where({ id: orderId }).update({
    status: normalizedStatus,
    updated_at: db.fn.now()
  });

  const updatedOrder = await db('orders').where({ id: orderId }).first();
  const product = await db('products').where({ id: updatedOrder.product_id }).first();
  const user = await db('users').where({ id: updatedOrder.user_id }).first();
  
  if (user && user.telegram_id) {
    await notifyUserAboutOrderStatus(user.telegram_id, updatedOrder, product);
  }

  // Clear cache
  await cacheDelete(generateCacheKey('stats_orders', 'daily'));
  await cacheDelete(generateCacheKey('stats_orders', 'weekly'));
  await cacheDelete(generateCacheKey('stats_orders', 'monthly'));

  return db('orders').where({ id: orderId }).first();
}

export async function refundOrder(orderId, reason = null, adminId = null) {
  const order = await db('orders').where({ id: orderId }).first();
  if (!order) throw new Error('Order not found');
  if (order.status === 'refunded') throw new Error('Order already refunded');
  if (order.status === 'pending') throw new Error('Cannot refund pending order');

  await db.transaction(async (trx) => {
    // Refund amount to user balance
    await trx('users')
      .where({ id: order.user_id })
      .increment('balance', order.amount)
      .update({ updated_at: trx.fn.now() });

    // Create refund transaction
    await trx('transactions').insert({
      user_id: order.user_id,
      type: 'refund',
      amount: order.amount,
      currency: order.currency,
      status: 'success',
      provider: 'admin',
      reference: `REFUND-${order.public_id}`,
      meta_json: JSON.stringify({ orderId: order.id, reason, adminId })
    });

    // Update order status
    await trx('orders').where({ id: orderId }).update({
      status: 'refunded',
      error_message: reason || 'Refunded by admin',
      updated_at: trx.fn.now()
    });
  });

  // Clear cache
  await cacheDelete(generateCacheKey('stats_orders', 'daily'));
  await cacheDelete(generateCacheKey('stats_orders', 'weekly'));
  await cacheDelete(generateCacheKey('stats_orders', 'monthly'));

  return db('orders').where({ id: orderId }).first();
}

