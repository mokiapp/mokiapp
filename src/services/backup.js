import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

const execAsync = promisify(exec);

/**
 * Create a database backup and send it to the designated Telegram group
 * @param {import('telegraf').Telegraf} bot - Telegraf bot instance
 */
export async function runDatabaseBackup(bot) {
  if (!env.backupGroupId) {
    logger.warn('Backup Group ID not configured, skipping backup');
    return;
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(process.cwd(), 'backups');
  
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  let backupPath = '';
  let fileName = '';

  try {
    if (env.dbClient === 'better-sqlite3' || env.dbClient === 'sqlite3') {
      fileName = `backup-${timestamp}.sqlite`;
      backupPath = path.join(backupDir, fileName);
      
      // For SQLite, we can just copy the file
      const sourcePath = path.resolve(env.sqliteFilename);
      if (!fs.existsSync(sourcePath)) {
        throw new Error(`SQLite file not found at ${sourcePath}`);
      }
      fs.copyFileSync(sourcePath, backupPath);
      
    } else if (env.dbClient === 'pg') {
      fileName = `backup-${timestamp}.sql`;
      backupPath = path.join(backupDir, fileName);
      
      // For PostgreSQL, use pg_dump
      // Assumes pg_dump is installed on the system
      const dbUrl = env.databaseUrl;
      await execAsync(`pg_dump "${dbUrl}" > "${backupPath}"`);
    } else {
      logger.error(`Unsupported DB client for backup: ${env.dbClient}`);
      return;
    }

    // Send to Telegram
    await bot.telegram.sendDocument(env.backupGroupId, {
      source: backupPath,
      filename: fileName
    }, {
      caption: `🗄 <b>Database Backup</b>\n\n📅 Sana: ${new Date().toLocaleString('uz-UZ')}\n📂 Fayl: <code>${fileName}</code>\n💾 Turi: ${env.dbClient}`,
      parse_mode: 'HTML'
    });

    logger.info(`Backup successfully sent to Telegram: ${fileName}`);

    // Optional: Delete local backup file after sending to save space
    fs.unlinkSync(backupPath);

  } catch (error) {
    logger.error('Database backup failed', error);
    try {
      await bot.telegram.sendMessage(env.backupGroupId, `❌ <b>Backup Xatoligi!</b>\n\n${error.message}`, { parse_mode: 'HTML' });
    } catch (err) {
      // Ignore
    }
  }
}
