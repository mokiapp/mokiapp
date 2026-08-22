import { db } from '../db/connection.js';

/**
 * Get user IDs for a broadcast segment
 * @param {'all'|'active_buyers'|'has_balance'|'inactive'} segment
 * @returns {Promise<Array<{telegram_id: string}>>}
 */
export async function getBroadcastSegment(segment) {
  const now = new Date();

  switch (segment) {
    case 'active_buyers': {
      // Bought something in the last 30 days
      const since30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      return db('users')
        .whereExists(
          db('orders')
            .select('id')
            .whereRaw('orders.user_id = users.id')
            .where('orders.created_at', '>=', since30)
            .where('orders.status', 'success')
        )
        .select('telegram_id');
    }

    case 'has_balance': {
      // Has balance > 0 BUT did NOT buy in the last 30 days
      const since30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      return db('users')
        .where('balance', '>', 0)
        .whereNotExists(
          db('orders')
            .select('id')
            .whereRaw('orders.user_id = users.id')
            .where('orders.created_at', '>=', since30)
            .where('orders.status', 'success')
        )
        .select('telegram_id');
    }

    case 'inactive': {
      // No activity in the last 60 days (no orders, no deposits)
      const since60 = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
      return db('users')
        .whereNotExists(
          db('orders')
            .select('id')
            .whereRaw('orders.user_id = users.id')
            .where('orders.created_at', '>=', since60)
        )
        .whereNotExists(
          db('deposits')
            .select('id')
            .whereRaw('deposits.user_id = users.id')
            .where('deposits.created_at', '>=', since60)
        )
        .select('telegram_id');
    }

    case 'all':
    default:
      return db('users').select('telegram_id');
  }
}

/**
 * Count users in a segment (for preview before sending)
 * @param {'all'|'active_buyers'|'has_balance'|'inactive'} segment
 * @returns {Promise<number>}
 */
export async function countBroadcastSegment(segment) {
  const users = await getBroadcastSegment(segment);
  return users.length;
}

/**
 * Send broadcast messages with rate limiting (30 msg/sec Telegram limit)
 * @param {Object} bot - Telegraf bot instance
 * @param {Array<{telegram_id: string}>} users
 * @param {string} message
 * @param {string} [parseMode='HTML']
 * @returns {Promise<{sent: number, failed: number}>}
 */
export async function sendBroadcast(bot, users, message, parseMode = 'HTML') {
  let sent = 0;
  let failed = 0;

  for (let i = 0; i < users.length; i++) {
    try {
      await bot.telegram.sendMessage(users[i].telegram_id, message, {
        parse_mode: parseMode
      });
      sent++;
    } catch {
      // User may have blocked the bot or deleted account
      failed++;
    }

    // Telegram rate limit: max ~30 messages/second per bot
    // We delay every 30 messages by 1 second to stay safe
    if (i > 0 && i % 30 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 1100));
    }
  }

  return { sent, failed };
}
