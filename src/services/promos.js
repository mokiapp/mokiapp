import { nanoid } from 'nanoid';
import { db } from '../db/connection.js';
import { env } from '../config/env.js';

export async function createPromo(data) {
  const code = String(data.code || nanoid(8)).toUpperCase();
  
  // Validate: either amount (for balance) or discount_percent (for discount) must be provided
  if (data.type === 'discount') {
    if (!data.discount_percent || Number(data.discount_percent) <= 0 || Number(data.discount_percent) > 100) {
      throw new Error('discount_percent must be between 1 and 100');
    }
  } else {
    if (!data.amount || Number(data.amount) <= 0) {
      throw new Error('amount is required for balance type promos');
    }
  }

  const [row] = await db('promo_codes').insert({
    code,
    type: data.type || 'balance',
    amount: data.type === 'discount' ? 0 : Number(data.amount),
    discount_percent: data.type === 'discount' ? Number(data.discount_percent) : null,
    min_order_amount: data.min_order_amount ? Number(data.min_order_amount) : 0,
    max_redemptions: data.maxRedemptions || data.max_redemptions || null,
    expires_at: data.expiresAt || data.expires_at || null,
    active: data.active ?? true,
    created_by: data.createdBy || null
  }).returning('*');
  return row || await db('promo_codes').where({ code }).first();
}

export async function listPromos(limit = 100) {
  return db('promo_codes').orderBy('created_at', 'desc').limit(limit);
}

export async function setPromoActive(id, active) {
  await db('promo_codes').where({ id }).update({ active: Boolean(active) });
  return db('promo_codes').where({ id }).first();
}

/**
 * Validate a promo code for use in an order (does NOT redeem it)
 * @param {string} code
 * @param {number} orderAmount
 * @returns {{ promo, discountAmount }} - promo object + calculated discount
 */
export async function validatePromoForOrder(code, orderAmount) {
  const promo = await db('promo_codes')
    .where({ code: String(code).trim().toUpperCase(), active: true })
    .first();

  if (!promo) throw new Error('Promo kod topilmadi yoki nofaol');
  if (promo.expires_at && new Date(promo.expires_at) < new Date()) throw new Error('Promo kod muddati tugagan');
  if (promo.max_redemptions && promo.redeemed_count >= promo.max_redemptions) {
    throw new Error("Promo kod limiti to'lgan");
  }

  if (promo.type === 'discount') {
    const minAmount = Number(promo.min_order_amount || 0);
    if (orderAmount < minAmount) {
      throw new Error(`Minimum buyurtma miqdori: ${minAmount.toLocaleString()} so'm`);
    }
    const discountAmount = Math.round(orderAmount * (Number(promo.discount_percent) / 100));
    return { promo, discountAmount, discountPercent: Number(promo.discount_percent) };
  }

  // For balance type, discount is 0 at order time (balance is added separately)
  return { promo, discountAmount: 0 };
}

export async function redeemPromo(userId, code, orderAmount = 0) {
  return db.transaction(async (trx) => {
    const promo = await trx('promo_codes').where({ code: String(code).trim().toUpperCase(), active: true }).first();
    if (!promo) throw new Error('Promo code not found');
    if (promo.expires_at && new Date(promo.expires_at) < new Date()) throw new Error('Promo code expired');
    if (promo.max_redemptions && promo.redeemed_count >= promo.max_redemptions) {
      throw new Error('Promo code limit reached');
    }

    const existing = await trx('promo_redemptions').where({ promo_code_id: promo.id, user_id: userId }).first();
    if (existing) throw new Error('Promo code already redeemed');

    let discountAmount = 0;

    if (promo.type === 'discount') {
      discountAmount = Math.round(orderAmount * (Number(promo.discount_percent) / 100));
    }

    await trx('promo_redemptions').insert({
      promo_code_id: promo.id,
      user_id: userId,
      amount: promo.type === 'balance' ? promo.amount : discountAmount
    }).returning('*');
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

    return { promo, discountAmount };
  });
}

