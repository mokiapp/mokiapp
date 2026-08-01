import { db } from '../db/connection.js';
import { cacheDelete, generateCacheKey } from '../config/redis.js';

export async function getCategoryImage(categoryId) {
  return db('category_images').where({ category_id: categoryId }).orderBy('created_at', 'desc').first();
}

export async function setCategoryImage(categoryId, imageUrl) {
  // Delete old image for this category
  await db('category_images').where({ category_id: categoryId }).del();

  // Insert new image
  await db('category_images').insert({
    category_id: categoryId,
    image_url: imageUrl
  });

  // Clear category cache
  await cacheDelete(generateCacheKey('categories', 'all'));

  return getCategoryImage(categoryId);
}

export async function deleteCategoryImage(categoryId) {
  await db('category_images').where({ category_id: categoryId }).del();

  // Clear category cache
  await cacheDelete(generateCacheKey('categories', 'all'));
}
