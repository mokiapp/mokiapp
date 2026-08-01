import { db } from '../db/connection.js';
import { createAutoPayCardPayment } from './autopaycard.js';
import { notifyAdminsAboutDeposit } from './notifications.js';
import { env } from '../config/env.js';

/**
 * Generate unique amount for auto payments
 * Adds a random amount between 1-99 to the original amount
 * @param {number} amount - Original amount
 * @returns {number} Unique amount
 */
export function generateUniqueAmount(amount) {
  const randomAddition = Math.floor(Math.random() * 99) + 1;
  return amount + randomAddition;
}

/**
 * Check if unique amount is already in use
 * @param {number} uniqueAmount - Unique amount to check
 * @returns {Promise<boolean>} Is in use or not
 */
export async function isUniqueAmountInUse(uniqueAmount) {
  const deposit = await db('deposits')
    .where({ unique_amount: uniqueAmount })
    .whereIn('status', ['pending', 'paid'])
    .first();
  
  return !!deposit;
}

/**
 * Generate a guaranteed unique amount
 * @param {number} amount - Original amount
 * @returns {Promise<number>} Unique amount
 */
export async function generateGuaranteedUniqueAmount(amount) {
  let uniqueAmount = generateUniqueAmount(amount);
  let attempts = 0;
  const maxAttempts = 100;
  
  while (await isUniqueAmountInUse(uniqueAmount) && attempts < maxAttempts) {
    uniqueAmount = generateUniqueAmount(amount);
    attempts++;
  }
  
  return uniqueAmount;
}

/**
 * Create a new deposit
 * @param {Object} depositData - Deposit data
 * @param {number} depositData.userId - User ID
 * @param {number} depositData.amount - Amount
 * @param {string} depositData.paymentMethod - 'manual' or 'auto'
 * @param {string} depositData.cardInfo - Card information
 * @param {string} depositData.receiptImage - Receipt image URL (for manual)
 * @param {string} depositData.telegramId - Telegram user ID (for auto payments)
 * @returns {Promise<Object>} Created deposit
 */
export async function createDeposit(depositData) {
  const { userId, amount, paymentMethod, cardInfo, receiptImage, telegramId } = depositData;
  
  let uniqueAmount = null;
  let orderId = null;
  let expiresAt = null;
  
  if (paymentMethod === 'auto') {
    uniqueAmount = await generateGuaranteedUniqueAmount(amount);
    
    // Call AutoPayCard API to create payment
    try {
      const autoPayCardResponse = await createAutoPayCardPayment({
        amount: uniqueAmount,
        clientUserId: telegramId,
        clientUserData: { plan: 'deposit' }
      });
      
      orderId = autoPayCardResponse.order_id;
      expiresAt = autoPayCardResponse.expires_at;
    } catch (error) {
      console.error('AutoPayCard API error:', error);
      throw new Error(`AutoPayCard API error: ${error.message}`);
    }
  }
  
  const [deposit] = await db('deposits')
    .insert({
      user_id: userId,
      order_id: orderId,
      amount,
      unique_amount: uniqueAmount,
      payment_method: paymentMethod,
      status: 'pending',
      receipt_image: receiptImage || null,
      card_info: cardInfo || null,
      expires_at: expiresAt || null,
      created_at: new Date(),
      updated_at: new Date()
    })
    .returning('*');

  // Notify admins about manual deposits
  if (paymentMethod === 'manual') {
    try {
      console.log('=== DEPOSIT NOTIFICATION DEBUG ===');
      console.log('Payment method is manual, proceeding with notification');
      console.log('Fetching user for deposit notification, userId:', userId);
      
      const user = await db('users').where({ id: userId }).first();
      console.log('User fetched:', JSON.stringify(user, null, 2));
      
      if (!user) {
        console.error('User not found for deposit notification');
        return deposit;
      }
      
      console.log('Calling notifyAdminsAboutDeposit for deposit:', deposit.id);
      console.log('Deposit object:', JSON.stringify(deposit, null, 2));
      
      await notifyAdminsAboutDeposit(deposit, user);
      console.log('Notification call completed successfully');
      console.log('=== END NOTIFICATION DEBUG ===');
    } catch (error) {
      console.error('=== NOTIFICATION ERROR ===');
      console.error('Error notifying admins about deposit:', error);
      console.error('Error stack:', error.stack);
      console.error('=== END NOTIFICATION ERROR ===');
      // Don't throw error, deposit was created successfully
    }
  } else {
    console.log('Payment method is not manual, skipping notification. Method:', paymentMethod);
  }
  
  return deposit;
}

/**
 * Get deposit by ID
 * @param {number} depositId - Deposit ID
 * @returns {Promise<Object|null>} Deposit
 */
export async function getDepositById(depositId) {
  return await db('deposits').where({ id: depositId }).first();
}

/**
 * Get deposits for a user
 * @param {number} userId - User ID
 * @param {Object} filters - Filters
 * @param {string} filters.status - Status filter
 * @param {string} filters.paymentMethod - Payment method filter
 * @param {number} filters.limit - Limit
 * @param {number} filters.offset - Offset
 * @returns {Promise<Array>} Deposits
 */
export async function getUserDeposits(userId, filters = {}) {
  const { status, paymentMethod, limit = 20, offset = 0 } = filters;
  
  let query = db('deposits').where({ user_id: userId });
  
  if (status) {
    query = query.where({ status });
  }
  
  if (paymentMethod) {
    query = query.where({ payment_method: paymentMethod });
  }
  
  return await query
    .orderBy('created_at', 'desc')
    .limit(limit)
    .offset(offset);
}

/**
 * Get all deposits (admin)
 * @param {Object} filters - Filters
 * @param {string} filters.status - Status filter
 * @param {string} filters.paymentMethod - Payment method filter
 * @param {number} filters.userId - User ID filter
 * @param {number} filters.limit - Limit
 * @param {number} filters.offset - Offset
 * @returns {Promise<Array>} Deposits
 */
export async function getAllDeposits(filters = {}) {
  const { status, paymentMethod, userId, limit = 50, offset = 0 } = filters;
  
  let query = db('deposits');
  
  if (status) {
    query = query.where({ status });
  }
  
  if (paymentMethod) {
    query = query.where({ payment_method: paymentMethod });
  }
  
  if (userId) {
    query = query.where({ user_id: userId });
  }
  
  return await query
    .select('deposits.*', 'users.telegram_id', 'users.username')
    .leftJoin('users', 'deposits.user_id', 'users.id')
    .orderBy('created_at', 'desc')
    .limit(limit)
    .offset(offset);
}

/**
 * Update deposit status
 * @param {number} depositId - Deposit ID
 * @param {string} status - New status
 * @param {Object} options - Options
 * @param {number} options.adminId - Admin ID (for cancellation)
 * @param {string} options.cancelReason - Cancel reason
 * @returns {Promise<Object>} Updated deposit
 */
export async function updateDepositStatus(depositId, status, options = {}) {
  const { adminId, cancelReason } = options;
  
  const updateData = {
    status,
    updated_at: new Date()
  };
  
  if (status === 'paid') {
    updateData.paid_at = new Date();
  }
  
  if (status === 'cancelled') {
    updateData.cancelled_at = new Date();
    updateData.cancelled_by = adminId || null;
    updateData.cancel_reason = cancelReason || null;
  }
  
  const [deposit] = await db('deposits')
    .where({ id: depositId })
    .update(updateData)
    .returning('*');
  
  return deposit;
}

/**
 * Process auto payment (when payment is detected)
 * @param {number} uniqueAmount - Unique amount
 * @param {string} transactionId - External transaction ID
 * @returns {Promise<Object|null>} Updated deposit or null
 */
export async function processAutoPayment(uniqueAmount, transactionId) {
  const deposit = await db('deposits')
    .where({ unique_amount: uniqueAmount, status: 'pending' })
    .first();
  
  if (!deposit) {
    return null;
  }
  
  const updated = await updateDepositStatus(deposit.id, 'paid');
  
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
    description: `Auto payment deposit #${deposit.id}`,
    created_at: new Date(),
    updated_at: new Date()
  });
  
  return updated;
}

/**
 * Get deposit statistics
 * @param {Object} filters - Filters
 * @returns {Promise<Object>} Statistics
 */
export async function getDepositStats(filters = {}) {
  const { userId } = filters;
  
  let query = db('deposits');
  
  if (userId) {
    query = query.where({ user_id: userId });
  }
  
  const total = await query.count('* as count').first();
  const pending = await query.clone().where({ status: 'pending' }).count('* as count').first();
  const paid = await query.clone().where({ status: 'paid' }).count('* as count').first();
  const cancelled = await query.clone().where({ status: 'cancelled' }).count('* as count').first();
  const failed = await query.clone().where({ status: 'failed' }).count('* as count').first();
  
  const totalAmount = await query.clone().where({ status: 'paid' }).sum('amount as total').first();
  
  return {
    total: parseInt(total.count) || 0,
    pending: parseInt(pending.count) || 0,
    paid: parseInt(paid.count) || 0,
    cancelled: parseInt(cancelled.count) || 0,
    failed: parseInt(failed.count) || 0,
    totalAmount: parseFloat(totalAmount.total) || 0
  };
}

/**
 * Get card information for display
 * @param {string} paymentMethod - Payment method
 * @returns {Promise<Object>} Card information
 */
export async function getCardInfo(paymentMethod) {
  // Try to get from settings first
  try {
    const { getSetting } = await import('./settings.js');
    
    const cardNumber = await getSetting(`card_${paymentMethod}_number`);
    const cardHolder = await getSetting(`card_${paymentMethod}_holder`) || 'BYZEN';
    const bank = await getSetting(`card_${paymentMethod}_bank`) || (paymentMethod === 'manual' ? 'Uzcard' : 'Humo');
    
    if (cardNumber) {
      return {
        cardNumber: cardNumber,
        cardHolder: cardHolder,
        bank: bank
      };
    }
  } catch (error) {
    console.error('Failed to get card info from settings:', error);
  }
  
  // Fallback to environment variables
  if (paymentMethod === 'auto' && env.autopaycard.cardLast4) {
    // For AutoPayCard, we only have last4 from env, so return a placeholder
    return {
      cardNumber: `**** ${env.autopaycard.cardLast4}`,
      cardHolder: 'BYZEN',
      bank: 'Humo'
    };
  }
  
  // Fallback to default card info
  const defaultCardInfo = {
    manual: {
      cardNumber: '8600 1234 5678 9012',
      cardHolder: 'BYZEN',
      bank: 'Uzcard'
    },
    auto: {
      cardNumber: '9860 1234 5678 9012',
      cardHolder: 'BYZEN',
      bank: 'Humo'
    }
  };
  
  return defaultCardInfo[paymentMethod] || defaultCardInfo.manual;
}

/**
 * Update card information in settings
 * @param {string} paymentMethod - Payment method
 * @param {Object} cardInfo - Card information
 * @returns {Promise<void>}
 */
export async function updateCardInfo(paymentMethod, cardInfo) {
  try {
    const { setSetting } = await import('./settings.js');
    
    await setSetting(`card_${paymentMethod}_number`, cardInfo.cardNumber);
    await setSetting(`card_${paymentMethod}_holder`, cardInfo.cardHolder || 'BYZEN');
    await setSetting(`card_${paymentMethod}_bank`, cardInfo.bank || (paymentMethod === 'manual' ? 'Uzcard' : 'Humo'));
  } catch (error) {
    console.error('Failed to update card info in settings:', error);
    throw new Error('Failed to update card information');
  }
}

/**
 * Cancel pending deposits older than specified hours
 * @param {number} hours - Hours threshold
 * @returns {Promise<number>} Number of cancelled deposits
 */
export async function cancelOldPendingDeposits(hours = 24) {
  const threshold = new Date(Date.now() - hours * 60 * 60 * 1000);
  
  const result = await db('deposits')
    .where({ status: 'pending' })
    .where('created_at', '<', threshold)
    .update({
      status: 'cancelled',
      cancelled_at: new Date(),
      cancel_reason: 'Auto-cancelled due to timeout',
      updated_at: new Date()
    });
  
  return result;
}
