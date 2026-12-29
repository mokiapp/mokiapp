import crypto from 'node:crypto';
import { env } from './config/env.js';
import { initWebSocketServer } from './utils/ws.js';
import { migrate } from './db/migrate.js';
import { closeDb } from './db/connection.js';
import { createBot } from './bot/index.js';
import { createServer } from './server.js';
import { syncOpenOrders } from './services/orders.js';
import { runDatabaseBackup } from './services/backup.js';
import manualPaymentRouter from './routes/manual-payment.route.js';

if (!env.botToken) {
  throw new Error('Missing required environment variable: BOT_TOKEN');
}

await migrate();

const bot = createBot();


const app = createServer(bot);

// Register manual payment router
app.use('/api', manualPaymentRouter(bot));

const server = app.listen(env.port, () => {
  console.log(`MOKI Bot API running on http://localhost:${env.port}`);
});

initWebSocketServer(server);

const webhookPath = '/telegram/webhook';
const useWebhook = env.publicUrl.startsWith('https://');

if (useWebhook) {
  const secretToken = crypto.createHash('sha256').update(env.botToken).digest('hex');
  app.use(await bot.createWebhook({
    domain: env.publicUrl,
    path: webhookPath,
    secret_token: secretToken
  }));
  console.log(`Telegram webhook set: ${env.publicUrl}${webhookPath}`);
} else {
  await bot.launch();
  console.log('Telegram bot started (polling)');
}

// Switch the bot menu button from legacy Mini App to command menu (non-fatal if offline)
bot.telegram.setChatMenuButton({ menu_button: { type: 'commands' } }).catch(() => {});
bot.telegram.setMyCommands([
  { command: 'start', description: 'Botni boshlash' },
  { command: 'admin', description: 'Admin panel' }
]).catch(() => {});

const syncTimer = setInterval(() => {
  syncOpenOrders().catch((error) => console.error('Order sync failed', error));
}, 60_000);

// Daily database backup at 3 AM (or defined interval)
// Using a simple interval check since we don't have a cron library yet
let lastBackupDate = null;
const backupTimer = setInterval(() => {
  const now = new Date();
  // Check if it's 3:00 AM and we haven't backed up today
  if (now.getHours() === 3 && now.getMinutes() === 0 && lastBackupDate !== now.toDateString()) {
    lastBackupDate = now.toDateString();
    runDatabaseBackup(bot).catch((error) => console.error('Daily backup failed', error));
  }
}, 60_000);

async function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  clearInterval(syncTimer);
  clearInterval(backupTimer);
  try {
    bot.stop(signal);
  } catch (error) {
    console.log(`Bot stop skipped: ${error.message}`);
  }
  await new Promise((resolve) => server.close(resolve));
  await closeDb();
  process.exit(0);
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
