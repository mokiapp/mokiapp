import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/connection.js';
import { env } from '../config/env.js';

export async function createPaymentOrder(userId, amount, provider) {
  const orderId = uuidv4();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes
  
  const [order] = await db('payment_orders').insert({
    order_id: orderId,
    user_id: userId,
    amount,
    currency: env.currency,
    provider,
    status: 'pending',
    expires_at: expiresAt
  }).returning('*');
  
  return order;
}

export async function updatePaymentOrderStatus(orderId, status, paymentData = {}) {
  const updateData = {
    status,
    updated_at: db.fn.now()
  };
  
  if (status === 'success') {
    updateData.paid_at = db.fn.now();
  }
  
  if (paymentData.payment_id) {
    updateData.payment_id = paymentData.payment_id;
  }
  
  if (paymentData.merchant_trans_id) {
    updateData.merchant_trans_id = paymentData.merchant_trans_id;
  }
  
  if (paymentData.payment_url) {
    updateData.payment_url = paymentData.payment_url;
  }
  
  await db('payment_orders').where({ order_id: orderId }).update(updateData);
  
  return getPaymentOrder(orderId);
}

export async function getPaymentOrder(orderId) {
  return db('payment_orders').where({ order_id: orderId }).first();
}

export async function getUserPaymentOrders(userId, limit = 10) {
  return db('payment_orders')
    .where({ user_id: userId })
    .orderBy('created_at', 'desc')
    .limit(limit);
}

export async function processSuccessfulPayment(orderId) {
  return db.transaction(async (trx) => {
    const order = await trx('payment_orders').where({ order_id: orderId }).first();
    if (!order) throw new Error('Order not found');
    if (order.status === 'success') return order;
    
    // Update order status
    await trx('payment_orders').where({ order_id: orderId }).update({
      status: 'success',
      paid_at: trx.fn.now(),
      updated_at: trx.fn.now()
    });
    
    // Add balance to user
    await trx('users')
      .where({ id: order.user_id })
      .increment('balance', Number(order.amount))
      .update({ updated_at: trx.fn.now() });
    
    // Create transaction record
    await trx('transactions').insert({
      user_id: order.user_id,
      type: 'deposit',
      amount: order.amount,
      currency: order.currency,
      status: 'success',
      provider: order.provider,
      reference: `PAY-${orderId.substring(0, 8).toUpperCase()}`,
      meta_json: JSON.stringify({ order_id: orderId, provider: order.provider })
    });
    
    return trx('payment_orders').where({ order_id: orderId }).first();
  });
}

export async function expirePaymentOrders() {
  const now = new Date();
  await db('payment_orders')
    .where('status', 'pending')
    .where('expires_at', '<', now)
    .update({
      status: 'expired',
      updated_at: db.fn.now()
    });
}

