import { nanoid } from 'nanoid';
import { db } from '../db/connection.js';
import { env } from '../config/env.js';

export async function createPromo(data) {
  const code = String(data.code || nanoid(8)).toUpperCase();
  const [id] = await db('promo_codes').insert({
    code,
    type: data.type || 'balance',
    amount: Number(data.amount),
    max_redemptions: data.maxRedemptions || data.max_redemptions || null,
    expires_at: data.expiresAt || data.expires_at || null,
    active: data.active ?? true,
    created_by: data.createdBy || null
  });
  return db('promo_codes').where({ id }).first();
}

export async function listPromos(limit = 100) {
  return db('promo_codes').orderBy('created_at', 'desc').limit(limit);
}

export async function setPromoActive(id, active) {
  await db('promo_codes').where({ id }).update({ active: Boolean(active) });
  return db('promo_codes').where({ id }).first();
}

export async function redeemPromo(userId, code) {
  return db.transaction(async (trx) => {
    const promo = await trx('promo_codes').where({ code: String(code).trim().toUpperCase(), active: true }).first();
    if (!promo) throw new Error('Promo code not found');
    if (promo.expires_at && new Date(promo.expires_at) < new Date()) throw new Error('Promo code expired');
    if (promo.max_redemptions && promo.redeemed_count >= promo.max_redemptions) {
      throw new Error('Promo code limit reached');
    }

    const existing = await trx('promo_redemptions').where({ promo_code_id: promo.id, user_id: userId }).first();
    if (existing) throw new Error('Promo code already redeemed');

    await trx('promo_redemptions').insert({
      promo_code_id: promo.id,
      user_id: userId,
      amount: promo.amount
    });
    await trx('promo_codes').where({ id: promo.id }).increment('redeemed_count', 1);

    if (promo.type === 'balance') {
      await trx('users').where({ id: userId }).increment('balance', Number(promo.amount));
      await trx('transactions').insert({
        user_id: userId,
        type: 'promo_bonus',
        amount: promo.amount,
        currency: env.currency,
        status: 'success',
        provider: 'internal',
        reference: `PROMO-${promo.code}-${userId}`,
        meta_json: JSON.stringify({ promoId: promo.id })
      });
    }

    return promo;
  });
}
