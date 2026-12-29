import { db } from '../db/connection.js';
import { cacheDelete, generateCacheKey } from '../config/redis.js';
import fs from 'fs';
import path from 'path';
import axios from 'axios';

const UPLOADS_DIR = path.join(process.cwd(), 'public', 'uploads');

// Ensure uploads directory exists
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export async function getCategoryImage(categoryId) {
  const cat = await db('categories').where({ id: categoryId }).first();
  return cat ? { image_url: cat.image_url } : null;
}

export async function setCategoryImage(categoryId, telegramFileUrl) {
  // If it's already a base64 string from the frontend, save it directly
  let imageUrlToSave = telegramFileUrl;
  
  if (!telegramFileUrl.startsWith('data:image')) {
    // If it's a telegram URL, we need to download it and convert to base64
    const response = await axios({
      url: telegramFileUrl,
      method: 'GET',
      responseType: 'arraybuffer'
    });
    
    const base64 = Buffer.from(response.data, 'binary').toString('base64');
    const contentType = response.headers['content-type'] || 'image/jpeg';
    imageUrlToSave = `data:${contentType};base64,${base64}`;
  }

  // Update category with new base64 string
  await db('categories').where({ id: categoryId }).update({
    image_url: imageUrlToSave,
    updated_at: db.fn.now()
  });

  // Clear category cache
  await cacheDelete(generateCacheKey('categories', 'all'));

  return { image_url: imageUrlToSave };
}

export async function deleteCategoryImage(categoryId) {
  const currentCategory = await db('categories').where({ id: categoryId }).first();
  if (currentCategory && currentCategory.image_url && currentCategory.image_url.startsWith('/uploads/')) {
    const oldFilePath = path.join(process.cwd(), 'public', currentCategory.image_url);
    if (fs.existsSync(oldFilePath)) {
      fs.unlinkSync(oldFilePath);
    }
  }

  await db('categories').where({ id: categoryId }).update({
    image_url: null,
    updated_at: db.fn.now()
  });

  // Clear category cache
  await cacheDelete(generateCacheKey('categories', 'all'));
}

