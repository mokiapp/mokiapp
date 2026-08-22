import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { db, closeDb } from '../src/db/connection.js';
import { env } from '../src/config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function uploadStartImage(imagePath) {
  try {
    // Check if file exists
    if (!fs.existsSync(imagePath)) {
      console.error('File not found:', imagePath);
      process.exit(1);
    }

    // Create uploads directory if it doesn't exist
    const uploadsDir = path.join(__dirname, '..', 'public', 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    // Generate unique filename
    const ext = path.extname(imagePath);
    const filename = `start-${crypto.randomBytes(16).toString('hex')}${ext}`;
    const destPath = path.join(uploadsDir, filename);

    // Copy file to uploads directory
    fs.copyFileSync(imagePath, destPath);
    console.log('File copied to:', destPath);

    // Generate public URL
    const publicUrl = `${env.publicUrl.replace(/\/$/, '')}/uploads/${filename}`;
    console.log('Public URL:', publicUrl);

    // Update database
    const existing = await db('start_config').first();
    if (existing) {
      await db('start_config').where({ id: existing.id }).update({
        image_url: publicUrl,
        updated_at: db.fn.now()
      });
      console.log('Database updated successfully');
    } else {
      const [id] = await db('start_config').insert({
        image_url: publicUrl,
        welcome_text: 'Welcome to Byzen.\nBuy products quickly and conveniently through our Mini App.',
        channel_button_text: '📢 Yangiliklar kanali',
        primary_button_text: '🛍 Xaridni boshlash'
      });
      console.log('Database record created with ID:', id);
    }

    console.log('\n✅ Start image uploaded successfully!');
    console.log('URL:', publicUrl);
    console.log('\nNow test /start in Telegram bot');

  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  } finally {
    await closeDb();
  }
}

// Get image path from command line
const imagePath = process.argv[2];
if (!imagePath) {
  console.log('Usage: node scripts/upload-start-image.js <image-path>');
  console.log('Example: node scripts/upload-start-image.js C:\\Users\\lenovo\\Pictures\\welcome.jpg');
  process.exit(1);
}

uploadStartImage(imagePath);
