import { env } from '../config/env.js';
import { db } from '../db/connection.js';

/**
 * AutoPayCard API Service
 * Handles integration with AutoPayCard payment gateway
 */

/**
 * Create a payment with AutoPayCard
 * @param {Object} paymentData - Payment data
 * @param {number} paymentData.amount - Unique amount to pay
 * @param {string} paymentData.clientUserId - Telegram user ID
 * @param {string} paymentData.clientUserData - Additional user data
 * @returns {Promise<Object>} Payment response with order_id
 */
export async function createAutoPayCardPayment(paymentData) {
  const { amount, clientUserId, clientUserData } = paymentData;
  
  if (!env.autopaycard.apiKey) {
    throw new Error('AutoPayCard API key not configured');
  }
  
  if (!env.autopaycard.cardLast4 || !env.autopaycard.cardGmail) {
    throw new Error('AutoPayCard card details not configured');
  }
  
  const webhookUrl = env.autopaycard.webhookUrl || `${env.publicUrl}/api/callbacks/autopaycard`;
  
  const requestBody = {
    amount: amount,
    card_last4: env.autopaycard.cardLast4,
    gmail: env.autopaycard.cardGmail,
    client_user_id: String(clientUserId),
    client_user_data: clientUserData || { plan: 'deposit' },
    webhook_url: webhookUrl
  };
  
  try {
    const response = await fetch(`${env.autopaycard.baseUrl}/api/create-payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': env.autopaycard.apiKey
      },
      body: JSON.stringify(requestBody)
    });
    
    const data = await response.json();
    
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'AutoPayCard API error');
    }
    
    return {
      success: true,
      order_id: data.order_id,
      amount: amount,
      card_last4: env.autopaycard.cardLast4,
      expires_at: new Date(Date.now() + env.autopaycard.paymentTimeout * 1000)
    };
  } catch (error) {
    console.error('AutoPayCard API error:', error);
    throw new Error(`AutoPayCard API error: ${error.message}`);
  }
}

/**
 * Process AutoPayCard webhook
 * @param {Object} webhookData - Webhook data from AutoPayCard
 * @returns {Promise<Object>} Processed deposit or null
 */
export async function processAutoPayCardWebhook(webhookData) {
  const { order_id, status, amount, card_last4, gmail, client_user_id, client_user_data, paid_at } = webhookData;
  
  if (!order_id) {
    throw new Error('Missing order_id in webhook data');
  }
  
  // Find deposit by order_id
  const deposit = await db('deposits').where({ order_id: order_id }).first();
  
  if (!deposit) {
    console.error(`Deposit not found for order_id: ${order_id}`);
    return null;
  }
  
  // Duplicate payment protection - check if already paid
  if (deposit.status === 'paid') {
    console.log(`Deposit #${deposit.id} already paid, skipping duplicate webhook`);
    return { success: true, duplicate: true, deposit };
  }
  
  // Only process paid status
  if (status !== 'paid') {
    console.log(`Deposit #${deposit.id} has status: ${status}, not processing`);
    return { success: true, deposit };
  }
  
  // Update deposit status to paid
  const updated = await db('deposits')
    .where({ id: deposit.id })
    .update({
      status: 'paid',
      paid_at: paid_at ? new Date(paid_at) : new Date(),
      transaction_id: order_id,
      updated_at: new Date()
    })
    .returning('*');
  
  // Add balance to user
  await db('users')
    .where({ id: deposit.user_id })
    .increment('balance', deposit.amount);
  
  // Create transaction record
  await db('transactions').insert({
    user_id: deposit.user_id,
    type: 'deposit',
    amount: deposit.amount,
    status: 'completed',
    provider: 'autopaycard',
    reference: `apc-${deposit.id}-${order_id}`,
    meta_json: JSON.stringify({
      order_id: order_id,
      card_last4: card_last4,
      payment_method: 'autopaycard'
    }),
    created_at: new Date(),
    updated_at: new Date()
  });
  
  // Log the transaction
  await logAutoPayCardTransaction({
    deposit_id: deposit.id,
    order_id: order_id,
    user_id: deposit.user_id,
    amount: deposit.amount,
    status: 'paid',
    webhook_data: webhookData
  });
  
  console.log(`AutoPayCard deposit #${deposit.id} processed successfully`);
  
  return { success: true, deposit: updated[0] };
}

/**
 * Log AutoPayCard transaction
 * @param {Object} logData - Transaction log data
 */
async function logAutoPayCardTransaction(logData) {
  try {
    // Create a transaction log table if it doesn't exist
    const hasLogTable = await db.schema.hasTable('autopaycard_logs');
    if (!hasLogTable) {
      await db.schema.createTable('autopaycard_logs', (table) => {
        table.increments('id').primary();
        table.integer('deposit_id');
        table.string('order_id');
        table.integer('user_id');
        table.decimal('amount', 15, 2);
        table.string('status');
        table.json('webhook_data');
        table.timestamps(true, true);
        
        table.index('order_id');
        table.index('deposit_id');
      });
    }
    
    await db('autopaycard_logs').insert({
      ...logData,
      created_at: new Date(),
      updated_at: new Date()
    }).returning('*');
  } catch (error) {
    console.error('Failed to log AutoPayCard transaction:', error);
  }
}

/**
 * Mark expired deposits
 * @returns {Promise<number>} Number of expired deposits marked
 */
export async function markExpiredAutoPayCardDeposits() {
  const now = new Date();
  
  const result = await db('deposits')
    .where({
      payment_method: 'auto',
      status: 'pending'
    })
    .where('expires_at', '<', now)
    .update({
      status: 'expired',
      updated_at: now
    });
  
  return result;
}

/**
 * Get AutoPayCard deposit by order_id
 * @param {string} orderId - AutoPayCard order ID
 * @returns {Promise<Object|null>} Deposit or null
 */
export async function getDepositByOrderId(orderId) {
  return await db('deposits').where({ order_id: orderId }).first();
}

/**
 * Check if order_id is already used
 * @param {string} orderId - AutoPayCard order ID
 * @returns {Promise<boolean>} Is used or not
 */
export async function isOrderIdUsed(orderId) {
  const deposit = await db('deposits').where({ order_id: orderId }).first();
  return !!deposit;
}

