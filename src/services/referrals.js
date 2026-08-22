import { db } from '../db/connection.js';
import { env } from '../config/env.js';
import { cacheGet, cacheSet, cacheDelete, generateCacheKey } from '../config/redis.js';

/**
 * Generate a unique referral code for a user
 * @param {number} userId - User ID
 * @returns {Promise<string>} Referral code
 */
export async function generateReferralCode(userId) {
  const existing = await db('users').where({ id: userId }).select('referral_code').first();
  if (existing?.referral_code) {
    return existing.referral_code;
  }

  // Generate a unique 8-character code
  const code = await generateUniqueCode();
  
  await db('users').where({ id: userId }).update({ referral_code: code });
  
  // Clear cache
  await cacheDelete(generateCacheKey('user', userId));
  
  return code;
}

/**
 * Generate a unique referral code
 * @returns {Promise<string>} Unique code
 */
async function generateUniqueCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // No I, O, 0, 1 to avoid confusion
  let code;
  let attempts = 0;
  
  do {
    code = '';
    for (let i = 0; i < 8; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    attempts++;
    
    if (attempts > 100) {
      throw new Error('Failed to generate unique referral code');
    }
  } while (await db('users').where({ referral_code: code }).first());
  
  return code;
}

/**
 * Validate and apply a referral code
 * @param {number} userId - User ID
 * @param {string} code - Referral code
 * @returns {Promise<Object>} Result with success status and bonus amount
 */
export async function applyReferralCode(userId, code) {
  // Check if user already used a referral code
  const user = await db('users').where({ id: userId }).select('referred_by').first();
  if (user?.referred_by) {
    return { success: false, error: 'Siz allaqachon referral kod ishlatgansiz' };
  }

  // Find the referrer
  const referrer = await db('users').where({ referral_code: code }).first();
  if (!referrer) {
    return { success: false, error: 'Noto\'g\'ri referral kod' };
  }

  if (referrer.id === userId) {
    return { success: false, error: 'O\'z referral kodingizni ishlatib bo\'lmaydi' };
  }

  // Apply referral bonus to both users
  const bonus = env.referralBonus || 1000;
  
  await db.transaction(async (trx) => {
    // Update referrer's balance
    await trx('users')
      .where({ id: referrer.id })
      .increment('balance', bonus);
    
    // Update new user's balance
    await trx('users')
      .where({ id: userId })
      .update({
        referred_by: referrer.id,
        balance: db.raw('balance + ?', [bonus])
      });
    
    // Log the referral transaction for referrer
    const refTimestamp = Date.now();
    await trx('transactions').insert({
      user_id: referrer.id,
      type: 'referral_bonus',
      amount: bonus,
      currency: 'UZS',
      status: 'completed',
      provider: 'internal',
      reference: `ref-${referrer.id}-${refTimestamp}`,
      meta_json: JSON.stringify({ description: `Referral bonus: ${code}` }),
      created_at: db.fn.now()
    });
    
    // Log the referral transaction for new user
    await trx('transactions').insert({
      user_id: userId,
      type: 'referral_bonus',
      amount: bonus,
      currency: 'UZS',
      status: 'completed',
      provider: 'internal',
      reference: `ref-${userId}-${refTimestamp}`,
      meta_json: JSON.stringify({ description: `Referral bonus: ${code}` }),
      created_at: db.fn.now()
    });
    
    // Log referral in referrals table
    await trx('referrals').insert({
      referrer_id: referrer.id,
      referred_user_id: userId,
      referral_code: code,
      bonus_amount: bonus,
      status: 'completed',
      created_at: db.fn.now()
    }).returning('*');
  });
  
  // Clear caches
  await cacheDelete(generateCacheKey('user', userId));
  await cacheDelete(generateCacheKey('user', referrer.id));
  
  return { success: true, bonus, referrer: referrer.username };
}

/**
 * Get referral statistics for a user
 * @param {number} userId - User ID
 * @returns {Promise<Object>} Referral statistics
 */
export async function getReferralStats(userId) {
  const cacheKey = generateCacheKey('referral_stats', userId);
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;

  const referrals = await db('referrals')
    .where({ referrer_id: userId })
    .count('* as count')
    .first();
  
  const totalBonus = await db('referrals')
    .where({ referrer_id: userId, status: 'completed' })
    .sum('bonus_amount as total')
    .first();
  
  const recentReferrals = await db('referrals')
    .select('referrals.*', 'users.username', 'users.telegram_id')
    .leftJoin('users', 'referrals.referred_user_id', 'users.id')
    .where({ referrer_id: userId })
    .orderBy('referrals.created_at', 'desc')
    .limit(10);
  
  const result = {
    totalReferrals: referrals.count || 0,
    totalBonus: totalBonus.total || 0,
    recentReferrals,
    referralCode: await db('users').where({ id: userId }).select('referral_code').first()
  };

  await cacheSet(cacheKey, result, 60);
  return result;
}

/**
 * Get all referrals (admin)
 * @param {Object} options - Query options
 * @returns {Promise<Array>} All referrals
 */
export async function getAllReferrals(options = {}) {
  const { limit = 100, offset = 0, status } = options;
  
  const query = db('referrals')
    .select(
      'referrals.*',
      'referrer.username as referrer_username',
      'referred.username as referred_username'
    )
    .leftJoin('users as referrer', 'referrals.referrer_id', 'referrer.id')
    .leftJoin('users as referred', 'referrals.referred_user_id', 'referred.id')
    .orderBy('referrals.created_at', 'desc')
    .limit(limit)
    .offset(offset);
  
  if (status) {
    query.where('referrals.status', status);
  }
  
  return query;
}

/**
 * Get referral leaderboard
 * @param {number} limit - Number of top referrers
 * @returns {Promise<Array>} Top referrers
 */
export async function getReferralLeaderboard(limit = 10) {
  const cacheKey = generateCacheKey('referral_leaderboard', limit);
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;

  const leaderboard = await db('referrals')
    .select(
      'users.id',
      'users.username',
      'users.telegram_id',
      db.raw('COUNT(referrals.id) as referral_count'),
      db.raw('SUM(referrals.bonus_amount) as total_bonus')
    )
    .leftJoin('users', 'referrals.referrer_id', 'users.id')
    .where('referrals.status', 'completed')
    .groupBy('users.id', 'users.username', 'users.telegram_id')
    .orderByRaw('COUNT(referrals.id) DESC')
    .limit(limit);
  
  await cacheSet(cacheKey, leaderboard, 300);
  return leaderboard;
}

