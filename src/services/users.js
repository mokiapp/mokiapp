import { nanoid } from 'nanoid';
import { db } from '../db/connection.js';
import { env } from '../config/env.js';

export async function getUserByTelegramId(telegramId) {
  return db('users').where({ telegram_id: String(telegramId) }).first();
}

export async function getUserById(id) {
  return db('users').where({ id }).first();
}

export async function ensureUser(from, startPayload) {
  const telegramId = String(from.id);
  const existing = await getUserByTelegramId(telegramId);
  if (existing) {
    const updateData = {};
    const nextFirstName = typeof from.first_name === 'string' ? from.first_name.trim() : null;
    const nextLastName = typeof from.last_name === 'string' ? from.last_name.trim() : null;
    if (from.username && from.username !== existing.username) updateData.username = from.username;
    if (nextFirstName && nextFirstName !== existing.first_name) updateData.first_name = nextFirstName;
    if (nextLastName !== null && nextLastName !== (existing.last_name || '')) {
      updateData.last_name = nextLastName || null;
    }
    if (Object.keys(updateData).length > 0) {
      updateData.updated_at = db.fn.now();
      await db('users').where({ id: existing.id }).update(updateData);
      return { ...existing, ...updateData };
    }
    return existing;
  }

  const referrer = startPayload
    ? await db('users').where({ referral_code: startPayload }).first()
    : null;

  const referralCode = nanoid(8).toUpperCase();
  
  // Fix for SQLite vs PostgreSQL returning difference
  const result = await db('users').insert({
    telegram_id: telegramId,
    username: from.username || null,
    first_name: from.first_name || null,
    last_name: from.last_name || null,
    referral_code: referralCode,
    referred_by: referrer?.id || null
  }).returning('id');
  
  const id = typeof result[0] === 'object' ? result[0].id : result[0];

  if (referrer) {
    await db('referrals').insert({
      referrer_id: referrer.id,
      referred_user_id: id,
      bonus_amount: env.referralBonus,
      status: 'pending'
    });
  }

  return getUserById(id);
}

export async function listUsers(limit = 50) {
  return db('users').orderBy('created_at', 'desc').limit(limit);
}

export async function getReferralStats(userId) {
  const rows = await db('referrals').where({ referrer_id: userId });
  const earnings = rows.reduce((sum, row) => sum + Number(row.bonus_amount || 0), 0);
  return {
    count: rows.length,
    earnings
  };
}
