import { Telegraf, Markup } from 'telegraf';
import { env, isConfiguredAdmin } from '../config/env.js';
import { db } from '../db/connection.js';
import { ensureUser, getReferralStats, getUserByTelegramId } from '../services/users.js';
import { createDepositRequest, approveDeposit, listTransactions, setBotInstance } from '../services/wallet.js';
import { listOrdersForUser, syncOrderStatus } from '../services/orders.js';
import { redeemPromo } from '../services/promos.js';
import { money, parsePositiveAmount } from '../utils/format.js';
import { adminMenu, mainMenu } from './keyboards.js';
import { sendStartMessage, validateStartFlowConfig } from './start.js';
import { setCategoryImage } from '../services/categoryImages.js';
import { setBotInstance as setNotificationBotInstance, notifyUserAboutDeposit } from '../services/notifications.js';

const pending = new Map();

export function createBot() {
  const bot = new Telegraf(env.botToken);
  const webAppUrl = `${env.publicUrl.replace(/\/$/, '')}/app`;

  // Set bot instance for notifications
  setBotInstance(bot);
  setNotificationBotInstance(bot);

  // Validate start flow configuration on bot startup
  const validation = validateStartFlowConfig();
  if (!validation.valid) {
    console.warn('Start flow configuration warnings:', validation.errors);
  }

  bot.use(async (ctx, next) => {
    // console.log('=== Bot middleware ===');
    // console.log('Message text:', ctx.message?.text);
    // console.log('From ID:', ctx.from?.id);
    
    if (ctx.from) {
      const payload = ctx.message?.text?.startsWith('/start ') ? ctx.message.text.split(' ')[1] : null;
      ctx.state.user = await ensureUser(ctx.from, payload);
    }
    return next();
  });

  bot.start(async (ctx) => {
    await sendStartMessage(ctx, webAppUrl);
  });

  // Admin command - add this before other commands to ensure it's registered
  bot.command('admin', async (ctx) => {
    console.log('=== /admin COMMAND TRIGGERED ===');
    console.log('User ID:', ctx.from.id);
    console.log('Username:', ctx.from.username);
    await showAdmin(ctx);
  });

  // Admin command to configure start flow
  bot.command('setstartimage', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) {
      return ctx.reply('❌ Admin only command');
    }
    ctx.reply('📷 Send me an image to set as the start flow image.\n\nOr send /cancel to cancel.');
  });

  // Admin command to upload category image
  bot.command('categoryimage', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) {
      return ctx.reply('❌ Admin only command');
    }

    try {
      const categories = await db('categories').where({ active: true }).orderBy('sort_order');

      const keyboard = categories.map(cat => [
        { text: `${cat.icon} ${cat.name}`, callback_data: `cat_select:${cat.id}` }
      ]);

      await ctx.reply('🎮 Kategoriyani tanlang:', {
        reply_markup: {
          inline_keyboard: keyboard
        }
      });
    } catch (error) {
      console.error('Error fetching categories:', error);
      ctx.reply('❌ Xatolik: ' + error.message);
    }
  });

  // Handle photo messages for admin
  bot.on('photo', async (ctx, next) => {
    if (!(await isAdmin(ctx.from.id))) return next();

    const state = pending.get(ctx.from.id);

    try {
      const photo = ctx.message.photo[ctx.message.photo.length - 1]; // Get largest photo
      const fileId = photo.file_id;

      // If user is uploading a category image
      if (state && state.type === 'category_image') {
        // Get file info to get the file URL
        const file = await ctx.telegram.getFile(fileId);
        const fileUrl = `https://api.telegram.org/file/bot${env.botToken}/${file.file_path}`;

        await setCategoryImage(state.categoryId, fileUrl);
        pending.delete(ctx.from.id);

        ctx.reply('✅ Kategoriya rasm muvaffaqiyatli yuklandi!\n\nWeb Appda yangilang.');
        return;
      }

      // Use file_id instead of URL (file_id is permanent and works with replyWithPhoto)
      const existing = await db('start_config').first();
      if (existing) {
        await db('start_config').where({ id: existing.id }).update({
          image_url: fileId, // Store file_id instead of URL
          updated_at: db.fn.now()
        });
      } else {
        await db('start_config').insert({
          image_url: fileId, // Store file_id instead of URL
          welcome_text: 'Welcome to Byzen.\nBuy products quickly and conveniently through our Mini App.',
          channel_button_text: '📢 Yangiliklar kanali',
          primary_button_text: '🛍 Xaridni boshlash'
        });
      }

      ctx.reply('✅ Start image updated successfully!\n\nTest it with /start');
    } catch (error) {
      console.error('Error setting image:', error);
      ctx.reply('❌ Failed to set image: ' + error.message);
    }
    return next();
  });

  // Handle text messages for admin (edit deposit amount)
  bot.on('text', async (ctx, next) => {
    if (!(await isAdmin(ctx.from.id))) return next();

    const state = pending.get(ctx.from.id);

    try {
      // Handle edit deposit amount
      if (state && state.type === 'edit_deposit_amount') {
        const newAmount = parsePositiveAmount(ctx.message.text);
        
        if (!newAmount || newAmount < 1000) {
          return ctx.reply('❌ Noto\'g\'ri summa. Minimum 1,000 so\'m.');
        }
        
        if (newAmount > 10000000) {
          return ctx.reply('❌ Summa juda katta. Maximum 10,000,000 so\'m.');
        }
        
        const depositId = state.depositId;
        const deposit = await db('deposits').where({ id: depositId }).first();
        
        if (!deposit) {
          pending.delete(ctx.from.id);
          return ctx.reply('❌ Depozit topilmadi');
        }
        
        if (deposit.status !== 'pending') {
          pending.delete(ctx.from.id);
          return ctx.reply(`⚠️ Depozit allaqachon ${deposit.status}`);
        }
        
        // Update deposit amount
        await db('deposits')
          .where({ id: depositId })
          .update({
            amount: newAmount,
            updated_at: new Date()
          });
        
        pending.delete(ctx.from.id);
        
        const formattedAmount = new Intl.NumberFormat('uz-UZ').format(newAmount);
        await ctx.reply(
          `✅ <b>Summa o\'zgartirildi!</b>\n\n💵 Yangi summa: ${formattedAmount} so'm\n🆔 Order ID: #${depositId}`,
          { parse_mode: 'HTML' }
        );
        
        console.log(`Deposit #${depositId} amount changed to ${newAmount} by admin ${ctx.from.id}`);
      }
    } catch (error) {
      console.error('Error handling text message:', error);
      ctx.reply('❌ Xatolik: ' + error.message);
    }
    return next();
  });

  bot.command('👤 profile', showProfile);
  bot.command('💰 wallet', showWallet);
  bot.command('📦 orders', showOrders);
  bot.command('🛠 admin', showAdmin);
  bot.command('🎟 promo', async (ctx) => {
    const code = ctx.message.text.split(/\s+/)[1];
    if (!code) return ctx.reply('Usage: /promo CODE');
    try {
      const promo = await redeemPromo(ctx.state.user.id, code);
      await ctx.reply(`Promo redeemed: +${money(promo.amount, env.currency)}`);
    } catch (error) {
      await ctx.reply(error.message);
    }
  });

  bot.action(/^cat_select:(.+)$/, async (ctx) => {
    try {
      await ctx.answerCbQuery();
      const categoryId = ctx.match[1];

      // Set pending state for category image upload
      pending.set(ctx.from.id, { type: 'category_image', categoryId });

      await ctx.editMessageText('📷 Endi rasm yuboring.\n\nRasm yuborilgach, u tanlangan kategoriya uchun o\'rnatiladi.');
    } catch (error) {
      console.error('Error in cat_select action:', error);
      await ctx.answerCbQuery('Error: ' + error.message);
    }
  });

  bot.action('menu:home', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      await ctx.editMessageText('✨byzen Botga xush kelibsiz! Kerakli bo\'limni tanlang:', mainMenu(webAppUrl));
    } catch (error) {
      console.error('Error in menu:home action:', error);
    }
  });
  bot.action('menu:profile', showProfile);
  bot.action('menu:wallet', showWallet);
  bot.action('menu:orders', showOrders);


  bot.action(/^order:sync:(\d+)$/, async (ctx) => {
    try {
      await ctx.answerCbQuery('Checking status...');
      const order = await syncOrderStatus(Number(ctx.match[1]));
      await ctx.reply(`Order ${order.public_id}: ${order.status}`);
    } catch (error) {
      console.error('Error in order:sync action:', error);
      await ctx.answerCbQuery('Error: ' + error.message);
    }
  });

  bot.action(/^admin:approve_deposit:(\d+)$/, async (ctx) => {
    try {
      if (!(await isAdmin(ctx.from.id))) {
        return ctx.answerCbQuery('❌ Ruxsat yo\'q');
      }
      await ctx.answerCbQuery('✅ Tasdiqlanmoqda...');
      const admin = await ensureAdmin(ctx.from.id);
      const tx = await approveDeposit(Number(ctx.match[1]), admin.id);
      // Remove inline keyboard after action (prevent double-click)
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => {});
      await ctx.reply(`✅ Depozit tasdiqlandi!\n\n💰 Summa: ${Number(tx.amount).toLocaleString()} so'm\n🔖 Ref: ${tx.reference}`);
    } catch (error) {
      console.error('Error approving deposit:', error);
      await ctx.answerCbQuery('❌ Xatolik: ' + error.message);
    }
  });

  bot.action(/^admin:reject_deposit:(\d+)$/, async (ctx) => {
    try {
      if (!(await isAdmin(ctx.from.id))) {
        return ctx.answerCbQuery('❌ Ruxsat yo\'q');
      }
      await ctx.answerCbQuery('❌ Rad etilmoqda...');
      const { rejectDeposit } = await import('../services/wallet.js');
      const admin = await ensureAdmin(ctx.from.id);
      const result = await rejectDeposit(Number(ctx.match[1]), 'Admin tomonidan rad etildi', admin.id);
      // Remove inline keyboard after action (prevent double-click)
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => {});
      await ctx.reply(`❌ Depozit rad etildi!\n\n🔖 Ref: ${result?.reference || ctx.match[1]}`);
    } catch (error) {
      console.error('Error rejecting deposit:', error);
      await ctx.answerCbQuery('❌ Xatolik: ' + error.message);
    }
  });

  bot.action(/^admin:add_amount_deposit:(\d+)$/, async (ctx) => {
    try {
      if (!(await isAdmin(ctx.from.id))) {
        return ctx.answerCbQuery('❌ Ruxsat yo\'q');
      }
      await ctx.answerCbQuery();
      // Remove inline keyboard after action
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => {});
      pending.set(ctx.from.id, { type: 'add_deposit_amount', depositId: Number(ctx.match[1]) });
      await ctx.reply('✏️ Qo\'shiladigan summani kiriting:');
    } catch (error) {
      console.error('Error in add amount deposit:', error);
      await ctx.answerCbQuery('❌ Xatolik: ' + error.message);
    }
  });

  // New deposit action handlers (matching notifications.js format)
  bot.action(/^deposit_approve:(\d+)$/, async (ctx) => {
    // Always remove the keyboard, even if already processed
    await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => {});

    if (!(await isAdmin(ctx.from.id))) {
      return ctx.answerCbQuery('❌ Admin only');
    }

    try {
      await ctx.answerCbQuery('✅ Tasdiqlanmoqda...');

      const depositId = Number(ctx.match[1]);
      const deposit = await db('deposits').where({ id: depositId }).first();

      if (!deposit) {
        return ctx.reply('❌ Depozit topilmadi');
      }

      if (deposit.status !== 'pending') {
        return ctx.reply(`⚠️ Depozit allaqachon ${deposit.status} holatida`);
      }

      // Update deposit status to paid
      await db('deposits').where({ id: depositId }).update({
        status: 'paid',
        paid_at: new Date(),
        updated_at: new Date()
      });

      // Add balance to user
      await db('users').where({ id: deposit.user_id }).increment('balance', deposit.amount);

      // Create transaction record
      await db('transactions').insert({
        user_id: deposit.user_id,
        type: 'deposit',
        amount: deposit.amount,
        status: 'completed',
        description: `Manual deposit #${depositId}`,
        created_at: new Date(),
        updated_at: new Date()
      });

      // Notify user
      const user = await db('users').where({ id: deposit.user_id }).first();
      if (user && user.telegram_id) {
        await notifyUserAboutDeposit(user.telegram_id, deposit, 'paid').catch(() => {});
        // Also notify via simple message
        await ctx.telegram.sendMessage(
          user.telegram_id,
          `✅ Depozit tasdiqlandi!\n\n💰 ${Number(deposit.amount).toLocaleString()} so'm balansingizga qo'shildi.`
        ).catch(() => {});
      }

      await ctx.reply(`✅ #${depositId} depozit tasdiqlandi! ${Number(deposit.amount).toLocaleString()} so'm qo'shildi.`);
      console.log(`Deposit #${depositId} approved by admin ${ctx.from.id}`);
    } catch (error) {
      console.error('Error approving deposit:', error);
      await ctx.reply('❌ Xatolik: ' + error.message);
    }
  });

  bot.action(/^deposit_reject:(\d+)$/, async (ctx) => {
    // Always remove the keyboard, even if already processed
    await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => {});

    if (!(await isAdmin(ctx.from.id))) {
      return ctx.answerCbQuery('❌ Admin only');
    }

    try {
      await ctx.answerCbQuery('❌ Rad etilmoqda...');

      const depositId = Number(ctx.match[1]);
      const deposit = await db('deposits').where({ id: depositId }).first();

      if (!deposit) {
        return ctx.reply('❌ Depozit topilmadi');
      }

      if (deposit.status !== 'pending') {
        return ctx.reply(`⚠️ Depozit allaqachon ${deposit.status} holatida`);
      }

      // Update deposit status to cancelled
      await db('deposits').where({ id: depositId }).update({
        status: 'cancelled',
        cancelled_at: new Date(),
        updated_at: new Date()
      });

      // Notify user
      const user = await db('users').where({ id: deposit.user_id }).first();
      if (user && user.telegram_id) {
        await ctx.telegram.sendMessage(
          user.telegram_id,
          `❌ Depozit rad etildi.\n\n💰 ${Number(deposit.amount).toLocaleString()} so'm\n\nSabab: Admin tomonidan bekor qilindi.`
        ).catch(() => {});
      }

      await ctx.reply(`❌ #${depositId} depozit rad etildi.`);
      console.log(`Deposit #${depositId} rejected by admin ${ctx.from.id}`);
    } catch (error) {
      console.error('Error rejecting deposit:', error);
      await ctx.reply('❌ Xatolik: ' + error.message);
    }
  });

  bot.action(/^deposit_edit:(\d+)$/, async (ctx) => {
    try {
      if (!(await isAdmin(ctx.from.id))) {
        return ctx.answerCbQuery('❌ Admin only');
      }
      
      await ctx.answerCbQuery('✏️ Summa o\'zgartirish');
      
      const depositId = Number(ctx.match[1]);
      const deposit = await db('deposits').where({ id: depositId }).first();
      
      if (!deposit) {
        return ctx.editMessageText('❌ Depozit topilmadi');
      }
      
      if (deposit.status !== 'pending') {
        return ctx.editMessageText(`⚠️ Depozit allaqachon ${deposit.status}`);
      }
      
      // Remove inline keyboard and set pending state
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
      pending.set(ctx.from.id, { type: 'edit_deposit_amount', depositId });
      
      await ctx.reply(
        `✏️ <b>Summa o\'zgartirish</b>\n\nHozirgi summa: ${new Intl.NumberFormat('uz-UZ').format(deposit.amount)} so'm\n\nYangi summani kiriting:`,
        { parse_mode: 'HTML' }
      );
    } catch (error) {
      console.error('Error editing deposit:', error);
      await ctx.answerCbQuery('❌ Xatolik: ' + error.message);
    }
  });

  // Order approval handlers
  bot.action(/^admin:approve_order:(\d+)$/, async (ctx) => {
    try {
      console.log('Approve order action triggered:', ctx.match[1]);
      if (!(await isAdmin(ctx.from.id))) {
        console.log('User not admin:', ctx.from.id);
        return ctx.answerCbQuery('Not allowed');
      }
      await ctx.answerCbQuery();
      const { syncOrderStatus } = await import('../services/orders.js');
      const order = await syncOrderStatus(Number(ctx.match[1]));
      console.log('Order status synced:', order);
      // Remove inline keyboard after action
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
      await ctx.reply(`Order status updated: ${order.status}`);
    } catch (error) {
      console.error('Error approving order:', error);
      await ctx.answerCbQuery('Error: ' + error.message);
    }
  });

  bot.action(/^admin:reject_order:(\d+)$/, async (ctx) => {
    try {
      console.log('Reject order action triggered:', ctx.match[1]);
      if (!(await isAdmin(ctx.from.id))) {
        console.log('User not admin:', ctx.from.id);
        return ctx.answerCbQuery('Not allowed');
      }
      await ctx.answerCbQuery();
      // Update order status to failed
      await db('orders').where({ id: Number(ctx.match[1]) }).update({
        status: 'failed',
        error_message: 'Rejected by admin',
        updated_at: db.fn.now()
      });
      console.log('Order rejected:', ctx.match[1]);
      // Remove inline keyboard after action
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
      await ctx.reply(`Order rejected`);
    } catch (error) {
      console.error('Error rejecting order:', error);
      await ctx.answerCbQuery('Error: ' + error.message);
    }
  });

  bot.hears('💰 Depozитlar', async (ctx) => {
    console.log('=== HEARS: Deposits ===');
    try {
      console.log(`[ADMIN] User ${ctx.from.id} viewing deposits`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      const rows = await db('transactions')
        .join('users', 'transactions.user_id', 'users.id')
        .select('transactions.*', 'users.username', 'users.telegram_id')
        .where({ 'transactions.type': 'deposit', 'transactions.status': 'pending' })
        .orderBy('transactions.created_at', 'asc')
        .limit(10);
      console.log(`[ADMIN] Found ${rows.length} pending deposits`);
      if (!rows.length) return ctx.reply('Kutilayotgan depozitlar yo\'q.', adminMenu());
      for (const tx of rows) {
        const message = `💰 Deposit ${tx.reference}\n` +
          `👤 @${tx.username || tx.telegram_id}\n` +
          `💵 Summa: ${money(tx.amount, tx.currency)}\n` +
          `${tx.meta?.card_type ? `💳 Karta: ${tx.meta.card_type}\n` : ''}` +
          `${tx.meta?.card_number ? `🔢 Raqam: ${tx.meta.card_number}\n` : ''}`;
        
        await ctx.reply(message, {
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Tasdiqlash', callback_data: `admin:approve_deposit:${tx.id}` },
                { text: '❌ Rad etish', callback_data: `admin:reject_deposit:${tx.id}` }
              ],
              [
                { text: '➕ Boshqa summa', callback_data: `admin:add_amount_deposit:${tx.id}` }
              ]
            ]
          }
        });
      }
      await ctx.reply('Boshqa amallar uchun pastki menyudan tanlang.', adminMenu());
    } catch (error) {
      console.error('Error in admin:deposits action:', error);
      await ctx.reply('Error: ' + error.message, adminMenu());
    }
  });

  bot.hears('📦 Buyurtmalar', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} viewing orders`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      const rows = await db('orders')
        .join('users', 'orders.user_id', 'users.id')
        .join('products', 'orders.product_id', 'products.id')
        .select('orders.*', 'users.username', 'users.telegram_id', 'products.name as product_name')
        .orderBy('orders.created_at', 'desc')
        .limit(10);
      
      if (!rows.length) return ctx.reply('Buyurtmalar yo\'q.', adminMenu());
      
      for (const order of rows) {
        const message = `📦 Buyurtma ${order.public_id}\n` +
          `👤 @${order.username || order.telegram_id}\n` +
          `🎮 Mahsulot: ${order.product_name}\n` +
          `💵 Summa: ${money(order.amount, order.currency)}\n` +
          `📊 Holat: ${order.status}\n` +
          `📅 Sana: ${new Date(order.created_at).toLocaleString('uz-UZ')}`;
        
        const keyboard = [];
        if (order.status === 'pending' || order.status === 'processing') {
          keyboard.push([
            { text: '🔄 Status yangilash', callback_data: `admin:approve_order:${order.id}` },
            { text: '❌ Rad etish', callback_data: `admin:reject_order:${order.id}` }
          ]);
        }
        
        await ctx.reply(message, {
          reply_markup: keyboard.length ? { inline_keyboard: keyboard } : undefined
        });
      }
      await ctx.reply('Boshqa amallar uchun pastki menyudan tanlang.', adminMenu());
    } catch (error) {
      console.error('Error in admin:orders action:', error);
      await ctx.reply('Xatolik: ' + error.message, adminMenu());
    }
  });

  bot.hears('👥 Foydalanuvchilar', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} viewing users`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      const users = await db('users')
        .orderBy('created_at', 'desc')
        .limit(10);
      
      if (!users.length) return ctx.reply('Foydalanuvchilar yo\'q.', adminMenu());
      
      let message = `👥 Foydalanuvchilar (oxirgi ${users.length} ta):\n\n`;
      for (const user of users) {
        message += `👤 @${user.username || user.telegram_id}\n` +
          `💵 Balans: ${money(user.balance, user.currency || env.currency)}\n` +
          `📅 Ro\'yxat: ${new Date(user.created_at).toLocaleString('uz-UZ')}\n` +
          `🚫 Ban: ${user.is_banned ? '❌ Ha' : '✅ Yo\'q'}\n\n`;
      }
      
      await ctx.reply(message, adminMenu());
    } catch (error) {
      console.error('Error in admin:users action:', error);
      await ctx.reply('Xatolik: ' + error.message, adminMenu());
    }
  });

  bot.hears('📢 Xabar yuborish', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} initiating broadcast`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      const userCount = await db('users').count({ total: '*' }).first();
      await ctx.reply(
        `📢 Broadcast xabar yuborish\n\n` +
        `👥 Jami foydalanuvchilar: ${userCount.total}\n\n` +
        `Xabar matnini yuboring. Xabar barcha foydalanuvchilarga yuboriladi.`,
        adminMenu()
      );
      pending.set(ctx.from.id, { type: 'broadcast' });
    } catch (error) {
      console.error('Error in admin:broadcast action:', error);
      await ctx.reply('Xatolik: ' + error.message, adminMenu());
    }
  });

  bot.hears('🎮 Mahsulotlar', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} viewing products`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      const products = await db('products').orderBy('category', 'sort_order').limit(20);
      if (!products.length) return ctx.reply('Mahsulotlar yo\'q.', adminMenu());
      
      let message = `📦 Mahsulotlar (${products.length} ta):\n\n`;
      for (const p of products) {
        message += `${p.name}\n` +
          `🎮 Kategoriya: ${p.category}\n` +
          `💵 Narx: ${money(p.price, p.currency)}\n` +
          `📊 Status: ${p.active ? '✅ Faol' : '❌ Nofaol'}\n\n`;
      }
      
      await ctx.reply(message + 'Mahsulotlarni boshqarish uchun Web Appdan foydalaning.', adminMenu());
    } catch (error) {
      console.error('Error in admin:products action:', error);
      await ctx.reply('Xatolik: ' + error.message, adminMenu());
    }
  });

  bot.hears('🎟 Promo kodlar', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} viewing promo codes`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      const promos = await db('promo_codes').orderBy('created_at', 'desc').limit(10);
      if (!promos.length) return ctx.reply('Promo kodlar yo\'q.', adminMenu());
      
      let message = `🎟 Promo kodlar (${promos.length} ta):\n\n`;
      for (const p of promos) {
        message += `🔑 Kod: ${p.code}\n` +
          `🎯 Turi: ${p.type}\n` +
          `💵 Miqdor: ${money(p.amount, env.currency)}\n` +
          `📊 Ishlatildi: ${p.redeemed_count}/${p.max_redemptions || '∞'}\n` +
          `📅 Yaratildi: ${new Date(p.created_at).toLocaleString('uz-UZ')}\n` +
          `📊 Status: ${p.active ? '✅ Faol' : '❌ Nofaol'}\n\n`;
      }
      
      await ctx.reply(message + 'Promo kodlarni boshqarish uchun Web Appdan foydalaning.', adminMenu());
    } catch (error) {
      console.error('Error in admin:promos action:', error);
      await ctx.reply('Xatolik: ' + error.message, adminMenu());
    }
  });

  bot.hears('💳 To\'lov usullari', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} viewing payment methods`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      const methods = await db('payment_methods').orderBy('sort_order');
      if (!methods.length) return ctx.reply('To\'lov usullari yo\'q.', adminMenu());
      
      let message = `💳 To\'lov usullari (${methods.length} ta):\n\n`;
      for (const m of methods) {
        message += `🏦 ${m.name}\n` +
          `💳 Karta: ${m.card_number || 'Kiritilmagan'}\n` +
          `👤 Egalik: ${m.card_holder || 'Kiritilmagan'}\n` +
          `📊 Status: ${m.active ? '✅ Faol' : '❌ Nofaol'}\n\n`;
      }
      
      await ctx.reply(message + 'To\'lov usullarini boshqarish uchun Web Appdan foydalaning.', adminMenu());
    } catch (error) {
      console.error('Error in admin:payment-methods action:', error);
      await ctx.reply('Xatolik: ' + error.message, adminMenu());
    }
  });

  bot.hears('⚙️ Sozlamalar', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} viewing settings`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      const settings = await db('system_settings').limit(15);
      if (!settings.length) return ctx.reply('Sozlamalar yo\'q.', adminMenu());
      
      let message = `⚙️ Sozlamalar (${settings.length} ta):\n\n`;
      for (const s of settings) {
        message += `🔑 ${s.key}\n` +
          `💵 Qiymat: ${s.value}\n` +
          `📊 Turi: ${s.type}\n\n`;
      }
      
      await ctx.reply(message + 'Sozlamalarni o\'zgartirish uchun Web Appdan foydalaning.', adminMenu());
    } catch (error) {
      console.error('Error in admin:settings action:', error);
      await ctx.reply('Xatolik: ' + error.message, adminMenu());
    }
  });

  bot.hears('👨‍💻 Adminlar', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} viewing admins`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      const admins = await db('admins')
        .join('users', 'admins.telegram_id', 'users.telegram_id')
        .select('admins.*', 'users.username')
        .orderBy('admins.created_at', 'desc');
      
      if (!admins.length) return ctx.reply('Adminlar yo\'q.', adminMenu());
      
      let message = `👨‍💻 Adminlar (${admins.length} ta):\n\n`;
      for (const a of admins) {
        message += `👤 @${a.username || a.telegram_id}\n` +
          `🎭 Rol: ${a.role}\n` +
          `📅 Qo\'shildi: ${new Date(a.created_at).toLocaleString('uz-UZ')}\n\n`;
      }
      
      await ctx.reply(message + 'Adminlarni boshqarish uchun Web Appdan foydalaning.', adminMenu());
    } catch (error) {
      console.error('Error in admin:admins action:', error);
      await ctx.reply('Xatolik: ' + error.message, adminMenu());
    }
  });

  bot.hears('📊 Statistika', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} viewing statistics`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      
      const userCount = await db('users').count({ total: '*' }).first();
      const orderCount = await db('orders').count({ total: '*' }).first();
      const pendingOrders = await db('orders').where({ status: 'pending' }).count({ total: '*' }).first();
      const successOrders = await db('orders').where({ status: 'success' }).count({ total: '*' }).first();
      const depositCount = await db('transactions').where({ type: 'deposit', status: 'success' }).count({ total: '*' }).first();
      const pendingDeposits = await db('transactions').where({ type: 'deposit', status: 'pending' }).count({ total: '*' }).first();
      const totalRevenue = await db('orders').where({ status: 'success' }).sum('amount as total').first();
      const totalDeposits = await db('transactions').where({ type: 'deposit', status: 'success' }).sum('amount as total').first();
      
      const message = `📊 Umumiy statistika:\n\n` +
        `👥 Foydalanuvchilar: ${userCount.total}\n` +
        `📦 Buyurtmalar: ${orderCount.total}\n` +
        `   ⏳ Kutilmoqda: ${pendingOrders.total}\n` +
        `   ✅ Muvaffaqiyatli: ${successOrders.total}\n` +
        `💰 Depozitlar: ${depositCount.total}\n` +
        `   ⏳ Kutilmoqda: ${pendingDeposits.total}\n` +
        `   ✅ Muvaffaqiyatli: ${depositCount.total - pendingDeposits.total}\n` +
        `💵 Jami daromad: ${money(totalRevenue.total || 0, env.currency)}\n` +
        `💵 Jami depozitlar: ${money(totalDeposits.total || 0, env.currency)}\n\n` +
        `Batafsil statistika uchun Web Appdan foydalaning.`;
      
      await ctx.reply(message, adminMenu());
    } catch (error) {
      console.error('Error in admin:stats action:', error);
      await ctx.reply('Xatolik: ' + error.message, adminMenu());
    }
  });

  bot.hears('📋 Loglar', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} viewing logs`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      const logs = await db('admin_logs')
        .join('admins', 'admin_logs.admin_id', 'admins.id')
        .select('admin_logs.*', 'admins.telegram_id as admin_telegram_id')
        .orderBy('admin_logs.created_at', 'desc');
      
      if (!logs.length) return ctx.reply('Loglar yo\'q.', adminMenu());
      
      let message = `📋 Barcha admin loglar (${logs.length} ta):\n\n`;
      for (const l of logs) {
        message += `━━━━━━━━━━━━━━━━━━━━\n` +
          `🎯 Amal: ${l.action}\n` +
          `📦 Ob\'ekt: ${l.entity_type}\n` +
          `🆔 Ob\'ekt ID: ${l.entity_id || 'N/A'}\n` +
          `👤 Admin: ${l.admin_telegram_id}\n` +
          `📅 Sana: ${new Date(l.created_at).toLocaleString('uz-UZ')}\n` +
          `📝 Izoh: ${l.details || 'Yo\'q'}\n` +
          `━━━━━━━━━━━━━━━━━━━━\n\n`;
      }
      
      await ctx.reply(message + 'Batafsil loglar uchun Web Appdan foydalaning.', adminMenu());
    } catch (error) {
      console.error('Error in admin:logs action:', error);
      await ctx.reply('Xatolik: ' + error.message, adminMenu());
    }
  });

  bot.hears('📤 Eksport', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} viewing export options`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      await ctx.reply('📤 Eksport funksiyalari:\n\n' +
        '📦 Buyurtmalarni eksport qilish\n' +
        '👥 Foydalanuvchilarni eksport qilish\n' +
        '💰 Transaksiyalarni eksport qilish\n' +
        '📋 Admin loglarni eksport qilish\n\n' +
        'Eksport qilish uchun Web Appdan foydalaning.', adminMenu());
    } catch (error) {
      console.error('Error in admin:export action:', error);
      await ctx.reply('Xatolik: ' + error.message, adminMenu());
    }
  });

  bot.hears('🖼 Start konfiguratsiya', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} viewing start config`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      const config = await db('start_config').first();
      if (!config) return ctx.reply('Start konfiguratsiya yo\'q.', adminMenu());
      
      const message = `🖼 Start konfiguratsiya:\n\n` +
        `📝 Xush kelibsiz matni:\n${config.welcome_text}\n\n` +
        `🔗 Kanal URL: ${config.channel_url || 'Yo\'q'}\n` +
        `🔘 Kanal tugma: ${config.channel_button_text}\n` +
        `🔘 Asosiy tugma: ${config.primary_button_text}\n` +
        `🖼 Rasm URL: ${config.image_url || 'Yo\'q'}\n\n` +
        `Konfiguratsiyani o\'zgartirish uchun Web Appdan foydalaning.`;
      
      await ctx.reply(message, adminMenu());
    } catch (error) {
      console.error('Error in admin:start-config action:', error);
      await ctx.reply('Xatolik: ' + error.message, adminMenu());
    }
  });

  bot.hears('❌ Yopish', async (ctx) => {
    try {
      console.log(`[ADMIN] User ${ctx.from.id} closing admin panel`);
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed');
      await ctx.reply('Admin panel yopildi.', Markup.removeKeyboard());
    } catch (error) {
      console.error('Error closing admin panel:', error);
      await ctx.reply('Error: ' + error.message);
    }
  });

  // Text handler must be LAST to allow hears handlers to process first
  bot.on('text', async (ctx, next) => {
    // console.log('=== Text handler ===');
    console.log('Message text:', ctx.message.text);
    // console.log('Is admin:', await isAdmin(ctx.from.id));
    
    const state = pending.get(ctx.from.id);
    // console.log('Pending state:', state);
    
    // If no pending state, let hears handlers process immediately
    if (!state) {
      console.log('No pending state, calling next() for hears handlers');
      return next(); // Let bot.hears() handlers handle admin menu buttons
    }
    
    // Only process if there's a pending state
    console.log('Processing pending state:', state.type);
    
    if (state.type === 'deposit') {
      const amount = parsePositiveAmount(ctx.message.text);
      if (!amount || amount < env.minDeposit) return ctx.reply(`Minimum deposit is ${money(env.minDeposit, env.currency)}.`);
      const tx = await createDepositRequest(ctx.state.user.id, amount, { note: ctx.message.text });
      pending.delete(ctx.from.id);
      return ctx.reply(`Deposit request created: ${tx.reference}\n${env.paymentInstructions}`);
    }

    if (state.type === 'add_deposit_amount') {
      const amount = parsePositiveAmount(ctx.message.text);
      if (!amount || amount <= 0) return ctx.reply('Please enter a valid amount.');
      
      const { approveDeposit } = await import('../services/wallet.js');
      const admin = await ensureAdmin(ctx.from.id);
      
      // Get the original deposit
      const deposit = await db('transactions').where({ id: state.depositId }).first();
      if (!deposit) {
        pending.delete(ctx.from.id);
        return ctx.reply('Deposit not found.');
      }
      
      // Update the deposit amount and approve
      await db('transactions').where({ id: state.depositId }).update({
        amount: amount,
        updated_at: db.fn.now()
      });
      
      const tx = await approveDeposit(state.depositId, admin.id);
      pending.delete(ctx.from.id);
      return ctx.reply(`Deposit approved with new amount: ${money(amount, deposit.currency)}`);
    }

    if (state.type === 'broadcast') {
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed.');
      const users = await db('users').select('telegram_id');
      let sent = 0;
      for (const user of users) {
        try {
          await ctx.telegram.sendMessage(user.telegram_id, ctx.message.text);
          sent += 1;
        } catch {
          // Ignore blocked users.
        }
      }
      pending.delete(ctx.from.id);
      return ctx.reply(`Broadcast sent to ${sent} users.`);
    }

  });

  bot.catch((error, ctx) => {
    console.error('Bot error:', error);
    console.error('Error details:', error.message);
    console.error('Error stack:', error.stack);
    return ctx?.reply?.(`Error: ${error.message}. Please try again.`);
  });

  return bot;
}

async function showProfile(ctx) {
  try {
    await ctx.answerCbQuery?.();
    const user = await getUserByTelegramId(ctx.from.id);
    const stats = await getReferralStats(user.id);
    const referralLink = `https://t.me/${ctx.botInfo?.username || 'YourBot'}?start=${user.referral_code}`;
    await ctx.reply(
      `Profil\nID: ${user.telegram_id}\nBalans: ${money(user.balance, env.currency)}\nReferallar: ${stats.count}\nReferral daromadi: ${money(stats.earnings, env.currency)}\n\nReferral link:\n${referralLink}`
    );
  } catch (error) {
    console.error('Error in showProfile:', error);
    await ctx.reply('Error loading profile: ' + error.message);
  }
}

async function showWallet(ctx) {
  try {
    await ctx.answerCbQuery?.();
    const txs = await listTransactions(ctx.state.user.id, 5);
    pending.set(ctx.from.id, { type: 'deposit' });
    const history = txs.map((tx) => `${tx.type} ${money(tx.amount, tx.currency)} - ${tx.status}`).join('\n') || 'No transactions yet.';
    await ctx.reply(`Balans: ${money(ctx.state.user.balance, env.currency)}\n\nOxirgi operatsiyalar:\n${history}\n\nDepozit summasini yuboring.`);
  } catch (error) {
    console.error('Error in showWallet:', error);
    await ctx.reply('Error loading wallet: ' + error.message);
  }
}

async function showOrders(ctx) {
  await ctx.answerCbQuery?.();
  const orders = await listOrdersForUser(ctx.state.user.id, 10);
  if (!orders.length) return ctx.reply('Hali buyurtmalar yo‘q.');
  for (const order of orders) {
    await ctx.reply(`${order.public_id}\n${order.product_name}\n${money(order.amount, order.currency)}\nStatus: ${order.status}`, {
      reply_markup: {
        inline_keyboard: [[{ text: 'Refresh status', callback_data: `order:sync:${order.id}` }]]
      }
    });
  }
}

async function showAdmin(ctx) {
  console.log('=== /admin command triggered ===');
  console.log('User ID:', ctx.from.id);
  console.log('Username:', ctx.from.username);
  
  const isAdminUser = await isAdmin(ctx.from.id);
  
  
  if (!isAdminUser) {
    console.log('User is not admin, denying access');
    return ctx.reply('❌ Siz admin emassiz. Bu faqat adminlar uchun.');
  }
  
  await ensureAdmin(ctx.from.id);
  await ctx.reply('Admin panel ochildi. Pastki menyudan kerakli bo\'limni tanlang:', adminMenu());
}

async function isAdmin(telegramId) {
  if (isConfiguredAdmin(telegramId)) return true;
  const row = await db('admins').where({ telegram_id: String(telegramId) }).first();
  return Boolean(row);
}

async function ensureAdmin(telegramId) {
  const existing = await db('admins').where({ telegram_id: String(telegramId) }).first();
  if (existing) return existing;
  const [id] = await db('admins').insert({ telegram_id: String(telegramId), role: 'owner' });
  return db('admins').where({ id }).first();
}

function labelForField(field) {
  return {
    playerId: 'Player/User ID',
    serverId: 'Server ID',
    telegramUsername: 'Telegram username'
  }[field] || field;
}
