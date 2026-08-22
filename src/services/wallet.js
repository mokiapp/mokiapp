import { nanoid } from 'nanoid';
import { db } from '../db/connection.js';
import { env } from '../config/env.js';

// Bot instance for sending notifications (will be set by the bot module)
let botInstance = null;

export function setBotInstance(bot) {
  botInstance = bot;
}

async function sendNotification(telegramId, message) {
  if (botInstance) {
    try {
      await botInstance.telegram.sendMessage(telegramId, message);
    } catch (error) {
      console.error('Failed to send notification:', error);
    }
  }
}

async function sendDepositNotificationToAdmin(deposit, user, receiptImageUrl) {
  console.log('sendDepositNotificationToAdmin called', { depositId: deposit.id, receiptImageUrl, botInstance: !!botInstance });
  
  if (!botInstance) {
    console.error('Bot instance not set');
    return;
  }

  try {
    const adminIds = await db('admins').select('telegram_id');
    console.log('Admin IDs found:', adminIds.length);
    
    if (!adminIds.length) {
      console.error('No admins configured');
      return;
    }

    const message = `
🆕 Yangi depozit so'rovi

👤 Username: @${user.username || user.first_name || 'Noma\'lum'}
🆔 User ID: ${user.telegram_id}
💰 Summa: ${Number(deposit.amount).toLocaleString()} ${deposit.currency}
💳 Karta turi: ${deposit.meta_json?.card_type || 'Noma\'lum'}
📝 Referensi: ${deposit.reference}
`;

    const inlineKeyboard = [
      [
        { text: '✅ Tasdiqlash', callback_data: `admin:approve_deposit:${deposit.id}` },
        { text: '❌ Rad etish', callback_data: `admin:reject_deposit:${deposit.id}` }
      ],
      [
        { text: '➕ Boshqa summa qo\'shish', callback_data: `admin:add_amount_deposit:${deposit.id}` }
      ]
    ];

    for (const admin of adminIds) {
      try {
        console.log(`Sending notification to admin ${admin.telegram_id}`);
        if (receiptImageUrl) {
          await botInstance.telegram.sendPhoto(admin.telegram_id, receiptImageUrl, {
            caption: message,
            parse_mode: 'HTML',
            reply_markup: { inline_keyboard: inlineKeyboard }
          });
          console.log(`Photo sent to admin ${admin.telegram_id}`);
        } else {
          await botInstance.telegram.sendMessage(admin.telegram_id, message, {
            parse_mode: 'HTML',
            reply_markup: { inline_keyboard: inlineKeyboard }
          });
          console.log(`Message sent to admin ${admin.telegram_id}`);
        }
      } catch (error) {
        console.error(`Failed to send deposit notification to admin ${admin.telegram_id}:`, error);
      }
    }
  } catch (error) {
    console.error('Failed to send deposit notification to admins:', error);
  }
}

export async function createDepositRequest(userId, amount, meta = {}) {
  const reference = `DEP-${nanoid(10).toUpperCase()}`;
  const [id] = await db('transactions').insert({
    user_id: userId,
    type: 'deposit',
    amount,
    currency: env.currency,
    status: 'pending',
    provider: 'manual',
    reference,
    meta_json: JSON.stringify(meta)
  }).returning('*');
  
  const deposit = await db('transactions').where({ id }).first();
  const user = await db('users').where({ id: userId }).first();
  
  // Send notification to admin if receipt image is provided
  if (meta.receipt_image) {
    await sendDepositNotificationToAdmin(deposit, user, meta.receipt_image);
  }
  
  return deposit;
}

export async function approveDeposit(transactionId, adminId = null) {
  return db.transaction(async (trx) => {
    const tx = await trx('transactions').where({ id: transactionId }).first();
    if (!tx) throw new Error('Transaction not found');
    if (tx.status !== 'pending') return tx;

    // Atomic update to prevent race conditions
    const updatedRows = await trx('transactions')
      .where({ id: tx.id, status: 'pending' })
      .update({
        status: 'success',
        admin_id: adminId,
        updated_at: trx.fn.now()
      });

    if (updatedRows === 0) {
      // Another request already processed this deposit
      return tx;
    }

    await trx('users')
      .where({ id: tx.user_id })
      .increment('balance', Number(tx.amount))
      .update({ updated_at: trx.fn.now() });

    const user = await trx('users').where({ id: tx.user_id }).first();
    const referral = await trx('referrals').where({ referred_user_id: tx.user_id, status: 'pending' }).first();
    if (referral) {
      await trx('users').where({ id: referral.referrer_id }).increment('balance', Number(referral.bonus_amount));
      await trx('referrals').where({ id: referral.id }).update({ status: 'paid' });
      await trx('transactions').insert({
        user_id: referral.referrer_id,
        type: 'referral_bonus',
        amount: referral.bonus_amount,
        currency: env.currency,
        status: 'success',
        provider: 'internal',
        reference: `REF-${nanoid(10).toUpperCase()}`,
        meta_json: JSON.stringify({ referredUserId: user.id })
      });
    }

    const updatedTx = await trx('transactions').where({ id: tx.id }).first();
    
    // Send notification to user
    await sendNotification(user.telegram_id, `✅ Depozit tasdiqlandi. Balansingizga ${Number(tx.amount).toLocaleString()} ${env.currency} qo'shildi.`);
    
    return updatedTx;
  });
}

export async function listTransactions(userId, limit = 10) {
  // Fetch actual transactions (which includes completed deposits, purchases, etc.)
  const transactions = await db('transactions')
    .where({ user_id: userId })
    .orderBy('created_at', 'desc')
    .limit(limit);
    
  // Fetch pending and cancelled deposits from the new deposits table
  // (Completed ones are already in transactions table)
  const recentDeposits = await db('deposits')
    .where({ user_id: userId })
    .whereIn('status', ['pending', 'cancelled', 'expired'])
    .orderBy('created_at', 'desc')
    .limit(limit);
    
  // Format deposits to look like transactions for the frontend
  const formattedDeposits = recentDeposits.map(d => ({
    id: `dep_${d.id}`, // prefix to avoid key collisions if any frontend relies on unique IDs
    user_id: d.user_id,
    type: 'deposit',
    amount: d.amount,
    currency: d.currency || 'UZS',
    status: d.status, // 'pending', 'cancelled', 'expired'
    provider: d.payment_method,
    reference: `dep-${d.id}`,
    created_at: d.created_at,
    updated_at: d.updated_at
  }));
  
  // Combine, sort by date descending, and apply limit
  const allHistory = [...formattedDeposits, ...transactions]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, limit);
    
  return allHistory;
}

export async function listPendingDeposits(limit = 50) {
  return db('transactions')
    .join('users', 'transactions.user_id', 'users.id')
    .select(
      'transactions.*',
      'users.telegram_id',
      'users.username',
      'users.first_name'
    )
    .where({ 'transactions.type': 'deposit', 'transactions.status': 'pending' })
    .orderBy('transactions.created_at', 'asc')
    .limit(limit);
}

export async function rejectDeposit(transactionId, reason, adminId = null) {
  return db.transaction(async (trx) => {
    const tx = await trx('transactions').where({ id: transactionId }).first();
    if (!tx) throw new Error('Transaction not found');
    if (tx.status !== 'pending') return tx;

    // Atomic update to prevent race conditions
    const updatedRows = await trx('transactions')
      .where({ id: tx.id, status: 'pending' })
      .update({
        status: 'failed',
        admin_id: adminId,
        updated_at: trx.fn.now()
      });

    if (updatedRows === 0) return tx;

    const user = await trx('users').where({ id: tx.user_id }).first();
    
    // Send notification to user
    await sendNotification(user.telegram_id, `❌ Depozit rad etildi. Sabab: ${reason}`);

    return trx('transactions').where({ id: tx.id }).first();
  });
}

