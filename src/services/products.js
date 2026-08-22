import { db } from '../db/connection.js';
import { env } from '../config/env.js';
import { cacheGet, cacheSet, cacheDelete, generateCacheKey } from '../config/redis.js';
import { getCategoryMarkup } from './categories.js';

// Fallback categories (used if database is empty or for reference)
export const FALLBACK_CATEGORIES = [
  { id: 'mlbb', label: '🎮 Mobile Legends' },
  { id: 'pubg', label: '⚡ PUBG UC' },
  { id: 'freefire', label: '☄ Free Fire' },
  { id: 'deltaforce', label: '🎯 Delta Force' },
  { id: 'arenabreakout', label: '🏆 Arena Breakout' },
  { id: 'standoff2', label: '🔫 Standoff 2' },
  { id: 'stars', label: '✨ Telegram Stars' },
  { id: 'premium', label: '💠 Premium' }
];

// Get categories from database (filtered by active status)
export async function getCategories() {
  const cacheKey = generateCacheKey('categories', 'all');
  const cached = await cacheGet(cacheKey);
  if (cached) {
    return cached;
  }

  const categories = await db('categories').where({ active: true }).orderBy('sort_order');

  // If no categories in database, use fallback
  if (categories.length === 0) {
    return FALLBACK_CATEGORIES;
  }

  // Add uploaded image URLs to categories
  for (const category of categories) {
    const image = await db('category_images')
      .where({ category_id: category.id })
      .orderBy('created_at', 'desc')
      .first();
    if (image) {
      category.image_url = image.image_url;
    }
  }

  await cacheSet(cacheKey, categories, 300_000); // Cache for 5 minutes
  return categories;
}

export const MLBB_MARKETS = [
  { id: 'uzb', labelUz: 'UZB', labelRu: 'UZB', regions: ['UZ'] },
  { id: 'global', labelUz: 'Global', labelRu: 'Global', regions: ['GLOBAL', 'GL', 'EU', 'NA', 'BR', 'VN', 'TH', 'TW', 'HK', 'KR', 'JP'] },
  { id: 'ph', labelUz: 'PH', labelRu: 'PH', regions: ['PH'] },
  { id: 'ru', labelUz: 'RU', labelRu: 'RU', regions: ['RU'] },
  { id: 'tr', labelUz: 'TR', labelRu: 'TR', regions: ['TR'] },
  { id: 'id', labelUz: 'ID', labelRu: 'ID', regions: ['ID'] },
  { id: 'sg', labelUz: 'SG', labelRu: 'SG', regions: ['SG'] },
  { id: 'my', labelUz: 'MY', labelRu: 'MY', regions: ['MY'] }
];

export function productFields(product) {
  try {
    return JSON.parse(product.fields_json || '[]');
  } catch {
    return [];
  }
}

/** Map API region code to MLBB price market tab */
export function regionToMlbbMarket(region) {
  const code = String(region || '').trim().toUpperCase();
  if (!code) return 'global';
  if (code === 'UZ') return 'uzb';
  if (code === 'PH') return 'ph';
  if (code === 'RU') return 'ru';
  if (code === 'TR') return 'tr';
  if (code === 'ID') return 'id';
  if (code === 'SG') return 'sg';
  if (code === 'MY') return 'my';
  for (const market of MLBB_MARKETS) {
    if (market.regions.includes(code)) return market.id;
  }
  return 'global';
}

/**
 * Apply markup percent to a price, rounding to nearest integer
 * @param {number} price
 * @param {number} markupPercent
 * @returns {number}
 */
export function applyMarkup(price, markupPercent) {
  if (!markupPercent || markupPercent === 0) return Number(price);
  return Math.ceil(Number(price) * (1 + Number(markupPercent) / 100));
}

export async function listProducts(category, market, serverId) {
  const cacheKey = generateCacheKey('products', category || 'all', market || 'default', serverId || 'all');
  
  // Try to get from cache
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;

  const query = db('products').where({ active: true }).orderBy([
    { column: 'sort_order', order: 'asc' },
    { column: 'price', order: 'asc' }
  ]);

  if (category) query.where({ category });

  if (category === 'mlbb' && market) {
    query.where({ market });
  } else if (category && category !== 'mlbb') {
    query.where({ market: 'default' });
  }

  const products = await query;

  // Apply server-specific pricing if available
  if (category === 'mlbb' && market && serverId) {
    for (const product of products) {
      const serverPricing = await db('product_pricing')
        .where({
          product_id: product.id,
          market: market,
          server_id: serverId,
          active: true
        })
        .first();
      
      if (serverPricing) {
        product.price = serverPricing.price;
        product.currency = serverPricing.currency;
        product.is_server_pricing = true;
      }
    }
  }

  // Apply category markup to all products
  if (category) {
    const markupPercent = await getCategoryMarkup(category);
    if (markupPercent > 0) {
      for (const product of products) {
        product.base_price = Number(product.price);
        product.price = applyMarkup(product.price, markupPercent);
        product.markup_percent = markupPercent;
      }
    }
  }

  // Cache the result for 10 minutes (increased)
  await cacheSet(cacheKey, products, 600);

  return products;
}

export async function listAllProducts(category) {
  const cacheKey = generateCacheKey('products_all', category || 'all');
  
  const cached = await cacheGet(cacheKey);
  if (cached) {
    return cached;
  }

  const query = db('products').orderBy([
    { column: 'category' },
    { column: 'market' },
    { column: 'sort_order' },
    { column: 'price' }
  ]);
  if (category) query.where({ category });
  const products = await query;
  
  await cacheSet(cacheKey, products, 300);
  
  return products;
}

export async function getProduct(id) {
  return db('products').where({ id, active: true }).first();
}

export async function upsertProduct(data) {
  const payload = {
    category: data.category,
    name: data.name,
    sku: data.sku,
    price: data.price,
    currency: data.currency || env.currency,
    external_product_id: data.externalProductId || data.external_product_id || data.sku,
    fields_json: JSON.stringify(data.fields || []),
    market: data.market || 'default',
    active: data.active ?? true,
    sort_order: data.sortOrder || data.sort_order || 0,
    updated_at: db.fn.now()
  };

  let productId;
  if (data.id) {
    await db('products').where({ id: data.id }).update(payload);
    productId = data.id;
  } else {
    [productId] = await db('products').insert(payload);
  }

  // Clear ALL product-related cache to ensure consistency
  await clearProductCache();

  return db('products').where({ id: productId }).first();
}

export async function setProductActive(id, active) {
  await db('products').where({ id }).update({ active: Boolean(active), updated_at: db.fn.now() });
  await clearProductCache();
  return db('products').where({ id }).first();
}

export async function setProductSortOrder(id, sortOrder) {
  await db('products').where({ id }).update({ sort_order: Number(sortOrder), updated_at: db.fn.now() });
  await clearProductCache();
  return db('products').where({ id }).first();
}

/** Helper to clear all product caches */
async function clearProductCache() {
  const patterns = [
    generateCacheKey('products', '*'),
    generateCacheKey('products_all', '*')
  ];
  for (const pattern of patterns) {
    await cacheDelete(pattern);
  }
}

/**
 * Bulk update product prices by a percentage
 * @param {Object} options
 * @param {string} options.category - Optional category filter
 * @param {string} options.market - Optional market filter
 * @param {number} options.percentage - Percentage to change (e.g. 5 for +5%, -5 for -5%)
 */
export async function bulkUpdatePrices({ category, market, percentage }) {
  if (!percentage || isNaN(percentage)) throw new Error('Invalid percentage');

  const factor = 1 + (percentage / 100);

  await db.transaction(async (trx) => {
    let query = trx('products');
    if (category) query = query.where({ category });
    if (market) query = query.where({ market });

    const products = await query.select('id', 'price');

    for (const product of products) {
      const newPrice = Math.round(Number(product.price) * factor);
      await trx('products')
        .where({ id: product.id })
        .update({ 
          price: newPrice,
          updated_at: trx.fn.now()
        });
    }
  });

  await clearProductCache();
  return { success: true, updatedCount: 'all matched' };
}

