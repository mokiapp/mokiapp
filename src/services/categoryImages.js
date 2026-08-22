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
  // Get current category to delete old image if it's local
  const currentCategory = await db('categories').where({ id: categoryId }).first();
  if (currentCategory && currentCategory.image_url && currentCategory.image_url.startsWith('/uploads/')) {
    const oldFilePath = path.join(process.cwd(), 'public', currentCategory.image_url);
    if (fs.existsSync(oldFilePath)) {
      fs.unlinkSync(oldFilePath);
    }
  }

  // Generate unique filename
  const filename = `category-${categoryId}-${Date.now()}.jpg`;
  const filePath = path.join(UPLOADS_DIR, filename);

  // Download image from Telegram or parse Base64
  if (telegramFileUrl.startsWith('data:image')) {
    // Base64 string from Web App
    const base64Data = telegramFileUrl.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Data, 'base64');
    fs.writeFileSync(filePath, buffer);
  } else {
    // HTTP URL from Telegram
    const response = await axios({
      url: telegramFileUrl,
      method: 'GET',
      responseType: 'stream'
    });

    const writer = fs.createWriteStream(filePath);
    response.data.pipe(writer);

    await new Promise((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });
  }

  const localUrl = `/uploads/${filename}`;

  // Update category with new image URL
  await db('categories').where({ id: categoryId }).update({
    image_url: localUrl,
    updated_at: db.fn.now()
  });

  // Clear category cache
  await cacheDelete(generateCacheKey('categories', 'all'));

  return { image_url: localUrl };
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
