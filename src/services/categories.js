import { db } from '../db/connection.js';
import { cacheDelete, generateCacheKey } from '../config/redis.js';

export async function listCategories() {
  return db('categories').orderBy('sort_order');
}

export async function getCategory(categoryId) {
  return db('categories').where({ id: categoryId }).first();
}

export async function setCategoryActive(categoryId, active) {
  await db('categories').where({ id: categoryId }).update({ active: Boolean(active), updated_at: db.fn.now() });

  // Clear category cache
  await cacheDelete(generateCacheKey('categories', 'all'));

  return db('categories').where({ id: categoryId }).first();
}

export async function setCategorySortOrder(categoryId, sortOrder) {
  await db('categories').where({ id: categoryId }).update({ sort_order: Number(sortOrder), updated_at: db.fn.now() });

  // Clear category cache
  await cacheDelete(generateCacheKey('categories', 'all'));

  return db('categories').where({ id: categoryId }).first();
}

export async function setCategoryIconUrl(categoryId, iconUrl) {
  await db('categories').where({ id: categoryId }).update({ icon_url: iconUrl, updated_at: db.fn.now() });

  // Clear category cache
  await cacheDelete(generateCacheKey('categories', 'all'));

  return db('categories').where({ id: categoryId }).first();
}

export async function createCategory(data) {
  const [id] = await db('categories').insert({
    id: data.id,
    name: data.name,
    icon: data.icon || '🎮',
    active: data.active !== undefined ? Boolean(data.active) : true,
    sort_order: data.sort_order !== undefined ? Number(data.sort_order) : 99
  });

  // Clear category cache
  await cacheDelete(generateCacheKey('categories', 'all'));

  return db('categories').where({ id }).first();
}

export async function updateCategory(categoryId, data) {
  const updateData = {};
  if (data.name !== undefined) updateData.name = data.name;
  if (data.icon !== undefined) updateData.icon = data.icon;
  if (data.active !== undefined) updateData.active = Boolean(data.active);
  if (data.sort_order !== undefined) updateData.sort_order = Number(data.sort_order);

  await db('categories').where({ id: categoryId }).update({
    ...updateData,
    updated_at: db.fn.now()
  });

  // Clear category cache
  await cacheDelete(generateCacheKey('categories', 'all'));

  return db('categories').where({ id: categoryId }).first();
}

export async function deleteCategory(categoryId) {
  await db('categories').where({ id: categoryId }).del();

  // Clear category cache
  await cacheDelete(generateCacheKey('categories', 'all'));

  return { success: true };
}
