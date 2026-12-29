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
import { sendMagicLoginMessage } from '../services/magicAuth.js';

const pending = new Map();

export function createBot() {
  const bot = new Telegraf(env.botToken);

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
      try {
        const rawPayload = ctx.message?.text?.startsWith('/start ') ? ctx.message.text.split(' ')[1] : null;
        const payload = rawPayload ? rawPayload.replace(/^ref_/, '') : null;
        ctx.state.user = await ensureUser(ctx.from, payload);
      } catch (error) {
        console.error('ensureUser failed:', error);
      }
    }
    return next();
  });

  async function handleMagicLoginRequest(ctx, redirectTo = '/app') {
    const user = ctx.state.user || (await ensureUser(ctx.from));
    if (user?.banned) {
      return ctx.reply('🚫 Sizning hisobingiz bloklangan.');
    }
    await sendMagicLoginMessage({
      telegram: ctx.telegram,
      chatId: ctx.chat?.id || ctx.from.id,
      user,
      redirectTo
    });
  }

  bot.start(async (ctx) => {
    try {
      await sendStartMessage(ctx);
    } catch (error) {
      console.error('Start command failed:', error);
      await ctx.reply('MOKI ga xush kelibsiz. Xaridni boshlash uchun pastdagi tugmani bosing.');
    }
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

  bot.command('cancel', async (ctx) => {
    const state = pending.get(ctx.from.id);
    if (state) {
      pending.delete(ctx.from.id);
      ctx.reply('✅ Amaliyot bekor qilindi.', { reply_markup: { remove_keyboard: true } });
    } else {
      ctx.reply('Bekor qilinadigan amaliyot yo\'q.', { reply_markup: { remove_keyboard: true } });
    }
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



  // Handle text messages for admin (edit deposit amount)
  bot.on('text', async (ctx, next) => {
    if (!(await isAdmin(ctx.from.id))) return next();

    const state = pending.get(ctx.from.id);

    try {
      // Handle edit deposit amount

        // Start text update
        if (state && state.type === 'start_text') {
          const newText = ctx.message.text;
          const existing = await db('start_config').first();
          if (existing) {
            await db('start_config').where({ id: existing.id }).update({
              welcome_text: newText,
              updated_at: db.fn.now()
            });
          } else {
            await db('start_config').insert({
              welcome_text: newText,
              channel_button_text: '👉 Yangiliklar kanali',
              primary_button_text: '🛍 Xaridni boshlash'
            });
          }
          pending.delete(ctx.from.id);
          return ctx.reply('✅ Start matni yangilandi!\n\n/start bilan tekshiring.');
        }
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

  bot.action('auth:magic_login', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      await handleMagicLoginRequest(ctx, '/app');
    } catch (error) {
      console.error('Error in auth:magic_login action:', error);
      await ctx.reply('❌ Kirish havolasini yaratishda xatolik yuz berdi: ' + error.message);
    }
  });

  bot.action('auth:magic_admin', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      if (!(await isAdmin(ctx.from.id))) {
        return ctx.reply('❌ Siz admin emassiz.');
      }
      await ensureAdmin(ctx.from.id);
      await handleMagicLoginRequest(ctx, '/app#admin');
    } catch (error) {
      console.error('Error in auth:magic_admin action:', error);
      await ctx.reply('❌ Admin kirish havolasini yaratishda xatolik yuz berdi: ' + error.message);
    }
  });

  bot.action('menu:home', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      await ctx.editMessageText('✨ MOKI botiga xush kelibsiz! Kerakli bo\'limni tanlang:', mainMenu());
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
      const adminRecord = await ensureAdmin(ctx.from.id);
      const reference = `dep-${depositId}-${Date.now()}`;
      await db('transactions').insert({
        user_id: deposit.user_id,
        type: 'deposit',
        amount: deposit.amount,
        status: 'completed',
        provider: 'manual',
        reference: reference,
        meta_json: JSON.stringify({ deposit_id: depositId, approved_by: adminRecord.id }),
        created_at: new Date(),
        updated_at: new Date()
      });

      // Notify user
      const user = await db('users').where({ id: deposit.user_id }).first();
      if (user && user.telegram_id) {
        // notifyUserAboutDeposit might not exist in the new file, or fails. We can keep the simple message below.
        // await notifyUserAboutDeposit(user.telegram_id, deposit, 'paid').catch(() => {});
        // Also notify via simple message
        await ctx.telegram.sendMessage(
          user.telegram_id,
          `✅ To'lovingiz tasdiqlandi!\n\n💰 Summa: ${Number(deposit.amount).toLocaleString()} so'm\n💳 Yangi balans: ${Number(Number(user.balance) + Number(deposit.amount)).toLocaleString('uz-UZ')} so'm\n\nRahmat! Xaridlaringiz muborak bo'lsin! 🎉`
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

  // ── Broadcast sub-menu ──────────────────────────────────────────────
  bot.action('admin:broadcast', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      if (!(await isAdmin(ctx.from.id))) return;
      const userCount = await db('users').count({ total: '*' }).first();
      await ctx.editMessageText(
        `📢 Xabar yuborish\n\n` +
        `👥 Jami foydalanuvchilar: ${userCount.total}\n\n` +
        `Qanday turdagi xabar yubormoqchisiz?`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                { text: '📝 Matn', callback_data: 'bc:text' },
                { text: '🖼 Rasm + matn', callback_data: 'bc:photo' }
              ],
              [
                { text: '🎬 Video + matn', callback_data: 'bc:video' },
                { text: '↗️ Forward (pereslat)', callback_data: 'bc:forward' }
              ],
              [{ text: '🔙 Orqaga', callback_data: 'admin:back' }]
            ]
          }
        }
      );
    } catch (error) {
      console.error('Error in admin:broadcast action:', error);
      await ctx.reply('Xatolik: ' + error.message);
    }
  });

  bot.action('bc:text', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      if (!(await isAdmin(ctx.from.id))) return;
      pending.set(ctx.from.id, { type: 'broadcast' });
      await ctx.editMessageText(
        '📝 Matn xabar yuborish\n\n' +
        'Xabar matnini yuboring.\n' +
        'Bekor qilish: /cancel',
        { reply_markup: { inline_keyboard: [[{ text: '🔙 Orqaga', callback_data: 'admin:broadcast' }]] } }
      );
    } catch (error) {
      console.error('Error in bc:text:', error);
    }
  });

  bot.action('bc:photo', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      if (!(await isAdmin(ctx.from.id))) return;
      pending.set(ctx.from.id, { type: 'broadcast_photo' });
      await ctx.editMessageText(
        '🖼 Rasm + matn xabar yuborish\n\n' +
        'Rasmni caption (tagiga matn) bilan yuboring.\n' +
        'Bekor qilish: /cancel',
        { reply_markup: { inline_keyboard: [[{ text: '🔙 Orqaga', callback_data: 'admin:broadcast' }]] } }
      );
    } catch (error) {
      console.error('Error in bc:photo:', error);
    }
  });

  bot.action('bc:video', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      if (!(await isAdmin(ctx.from.id))) return;
      pending.set(ctx.from.id, { type: 'broadcast_video' });
      await ctx.editMessageText(
        '🎬 Video + matn xabar yuborish\n\n' +
        'Videoni caption (tagiga matn) bilan yuboring.\n' +
        'Bekor qilish: /cancel',
        { reply_markup: { inline_keyboard: [[{ text: '🔙 Orqaga', callback_data: 'admin:broadcast' }]] } }
      );
    } catch (error) {
      console.error('Error in bc:video:', error);
    }
  });

  bot.action('bc:forward', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      if (!(await isAdmin(ctx.from.id))) return;
      pending.set(ctx.from.id, { type: 'broadcast_forward' });
      await ctx.editMessageText(
        '↗️ Forward (pereslat) xabar yuborish\n\n' +
        'Botga ixtiyoriy xabar yuboring yoki forward qiling — u barcha foydalanuvchilarga aynan shundayligicha yuboriladi.\n' +
        'Bekor qilish: /cancel',
        { reply_markup: { inline_keyboard: [[{ text: '🔙 Orqaga', callback_data: 'admin:broadcast' }]] } }
      );
    } catch (error) {
      console.error('Error in bc:forward:', error);
    }
  });

  // ── Universal broadcast helper ─────────────────────────────────────
  async function broadcastToAll(ctx, sendFn) {
    const users = await db('users').select('telegram_id');
    let sent = 0, failed = 0;
    await ctx.reply(`⏳ Yuborilmoqda... (${users.length} ta foydalanuvchi)`);
    for (const user of users) {
      try {
        await sendFn(user.telegram_id);
        sent++;
      } catch {
        failed++;
      }
    }
    pending.delete(ctx.from.id);
    return ctx.reply(
      `✅ Broadcast yakunlandi!\n\n` +
      `📨 Yuborildi: ${sent}\n` +
      `❌ Xatolik: ${failed}\n` +
      `👥 Jami: ${users.length}`
    );
  }

  // ── Broadcast: photo handler ───────────────────────────────────────
  bot.on('photo', async (ctx, next) => {
    if (!(await isAdmin(ctx.from.id))) return next();
    const state = pending.get(ctx.from.id);

    try {
      const photo = ctx.message.photo[ctx.message.photo.length - 1];
      const fileId = photo.file_id;

      // Category image upload
      if (state && state.type === 'category_image') {
        const file = await ctx.telegram.getFile(fileId);
        const fileUrl = `https://api.telegram.org/file/bot${env.botToken}/${file.file_path}`;
        await setCategoryImage(state.categoryId, fileUrl);
        pending.delete(ctx.from.id);
        return ctx.reply('✅ Kategoriya rasm muvaffaqiyatli yuklandi!\n\nSaytda yangilang.');
      }

      // Start image upload
      if (state && state.type === 'start_image') {
        const existing = await db('start_config').first();
        if (existing) {
          await db('start_config').where({ id: existing.id }).update({
            image_url: fileId,
            updated_at: db.fn.now()
          });
        } else {
          await db('start_config').insert({
            image_url: fileId,
            welcome_text: 'Welcome to MOKI.\nBuy products quickly and conveniently through our bot.',
            channel_button_text: '📢 Yangiliklar kanali',
            primary_button_text: '🛍 Xaridni boshlash'
          });
        }
        pending.delete(ctx.from.id);
        return ctx.reply('✅ Start image yangilandi!\n\n/start bilan tekshiring.');
      }

      // Broadcast photo
      if (state && state.type === 'broadcast_photo') {
        const caption = ctx.message.caption || '';
        return broadcastToAll(ctx, (tid) =>
          ctx.telegram.sendPhoto(tid, fileId, { caption })
        );
      }

      // Broadcast forward — any message type
      if (state && state.type === 'broadcast_forward') {
        return broadcastToAll(ctx, (tid) =>
          ctx.telegram.forwardMessage(tid, ctx.message.chat.id, ctx.message.message_id)
        );
      }
    } catch (error) {
      console.error('Error in photo handler:', error);
      ctx.reply('❌ Xatolik: ' + error.message);
    }
    return next();
  });

  // ── Broadcast: video handler ───────────────────────────────────────
  bot.on('video', async (ctx, next) => {
    if (!(await isAdmin(ctx.from.id))) return next();
    const state = pending.get(ctx.from.id);
    if (!state) return next();

    try {
      if (state.type === 'broadcast_video') {
        const fileId = ctx.message.video.file_id;
        const caption = ctx.message.caption || '';
        return broadcastToAll(ctx, (tid) =>
          ctx.telegram.sendVideo(tid, fileId, { caption })
        );
      }
      if (state.type === 'broadcast_forward') {
        return broadcastToAll(ctx, (tid) =>
          ctx.telegram.forwardMessage(tid, ctx.message.chat.id, ctx.message.message_id)
        );
      }
    } catch (error) {
      console.error('Error in video handler:', error);
      ctx.reply('❌ Xatolik: ' + error.message);
    }
    return next();
  });

  // ── Broadcast: sticker/animation/document/voice forward ────────────
  for (const msgType of ['sticker', 'animation', 'document', 'voice', 'audio', 'video_note']) {
    bot.on(msgType, async (ctx, next) => {
      if (!(await isAdmin(ctx.from.id))) return next();
      const state = pending.get(ctx.from.id);
      if (!state || state.type !== 'broadcast_forward') return next();

      try {
        return broadcastToAll(ctx, (tid) =>
          ctx.telegram.forwardMessage(tid, ctx.message.chat.id, ctx.message.message_id)
        );
      } catch (error) {
        console.error(`Error in ${msgType} broadcast:`, error);
        ctx.reply('❌ Xatolik: ' + error.message);
      }
      return next();
    });
  }

  // ── Text handler — processes pending states ────────────────────────
  bot.on('text', async (ctx, next) => {
    const state = pending.get(ctx.from.id);

    // No pending state - pass through
    if (!state) return next();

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
      const deposit = await db('transactions').where({ id: state.depositId }).first();
      if (!deposit) {
        pending.delete(ctx.from.id);
        return ctx.reply('Deposit not found.');
      }
      await db('transactions').where({ id: state.depositId }).update({ amount, updated_at: db.fn.now() });
      const tx = await approveDeposit(state.depositId, admin.id);
      pending.delete(ctx.from.id);
      return ctx.reply(`Deposit approved with new amount: ${money(amount, deposit.currency)}`);
    }

    // Text broadcast
    if (state.type === 'broadcast') {
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed.');
      return broadcastToAll(ctx, (tid) =>
        ctx.telegram.sendMessage(tid, ctx.message.text)
      );
    }

    // Forward broadcast — text messages included
    if (state.type === 'broadcast_forward') {
      if (!(await isAdmin(ctx.from.id))) return ctx.reply('Not allowed.');
      return broadcastToAll(ctx, (tid) =>
        ctx.telegram.forwardMessage(tid, ctx.message.chat.id, ctx.message.message_id)
      );
    }
  });

  // ── Admin: Back (return to main admin menu) ─────────────────────────────
  bot.action('admin:back', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      if (!(await isAdmin(ctx.from.id))) return;
      await ctx.editMessageText(
        'Admin panel ochildi. Pastki menyudan kerakli bo\'limni tanlang:',
        adminMenu().reply_markup
      );
    } catch (error) {
      console.error('Error in admin:back:', error);
      await ctx.answerCbQuery('Xatolik: ' + error.message);
    }
  });

  // ── Admin: Statistics ────────────────────────────────────────────────────
  bot.action('admin:stats', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      if (!(await isAdmin(ctx.from.id))) return;
      const [userCount, orderCount, depositSum] = await Promise.all([
        db('users').count({ total: '*' }).first(),
        db('orders').count({ total: '*' }).first(),
        db('deposits').where({ status: 'approved' }).sum({ total: 'amount' }).first()
      ]);
      const totalDeposit = depositSum?.total ? Number(depositSum.total) : 0;
      await ctx.editMessageText(
        `📊 Statistika\n\n` +
        `👥 Foydalanuvchilar: ${userCount?.total || 0}\n` +
        `📦 Buyurtmalar: ${orderCount?.total || 0}\n` +
        `💰 Jami depozitlar: ${(totalDeposit / 100).toFixed(0)} so'm\n`,
        {
          reply_markup: {
            inline_keyboard: [
              [{ text: '🔙 Orqaga', callback_data: 'admin:back' }]
            ]
          }
        }
      );
    } catch (error) {
      console.error('Error in admin:stats:', error);
      await ctx.reply('Xatolik: ' + error.message);
    }
  });

  // ── Admin: Category Image ────────────────────────────────────────────────
  bot.action('admin:category_image', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      if (!(await isAdmin(ctx.from.id))) return;
      const cats = await db('categories').where({ active: true }).orderBy('sort_order');
      const keyboard = cats.map(cat => [
        { text: `${cat.icon || '📁'} ${cat.name}`, callback_data: `cat_select:${cat.id}` }
      ]);
      keyboard.push([{ text: '🔙 Orqaga', callback_data: 'admin:back' }]);
      await ctx.editMessageText(
        '🖼 Kategoriya rasmini yuklash\n\nKategoriyani tanlang:',
        { reply_markup: { inline_keyboard: keyboard } }
      );
    } catch (error) {
      console.error('Error in admin:category_image:', error);
      await ctx.reply('Xatolik: ' + error.message);
    }
  });

  // ── Admin: Start Config ──────────────────────────────────────────────────
  bot.action('admin:start_config', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      if (!(await isAdmin(ctx.from.id))) return;
      pending.set(ctx.from.id, { type: 'start_image' });
      await ctx.editMessageText(
        '⚙️ Start rasmi\n\n' +
        'Botga birinchi kirganda foydalanuvchilarga ko\'rsatiladigan rasm.\n\n' +
        'Yangi rasm yuborish uchun rasmni yuboring.\n' +
        'Bekor qilish: /cancel',
        {
          reply_markup: {
            inline_keyboard: [
              [{ text: '🔙 Orqaga', callback_data: 'admin:back' }]
            ]
          }
        }
      );
    } catch (error) {
      console.error('Error in admin:start_config:', error);
      await ctx.reply('Xatolik: ' + error.message);
    }
  });


  // ── Admin: Start Text ──
  bot.action('admin:start_text', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      if (!(await isAdmin(ctx.from.id))) return;
      pending.set(ctx.from.id, { type: 'start_text' });
      await ctx.editMessageText(
        '📝 Start matni\n\n' +
        'Botga birinchi kirganda chiqadigan xabarni tahrirlash.\n\n' +
        'Yangi matnni yuboring (Markdown formatida mumkin).\n' +
        'Bekor qilish: /cancel',
        {
          reply_markup: {
            inline_keyboard: [
              [{ text: '🔙 Orqaga', callback_data: 'admin:back' }]
            ]
          }
        }
      );
    } catch (error) {
      console.error('Error in admin:start_text:', error);
    }
  });
  // ── Admin: Close ────────────────────────────────────────────────────────
  bot.action('admin:close', async (ctx) => {
    try {
      await ctx.answerCbQuery('Yopildi ✅');
      await ctx.deleteMessage();
    } catch (error) {
      // If can't delete, just answer
      await ctx.answerCbQuery('Yopildi');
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
  const result = await db('admins').insert({ telegram_id: String(telegramId), role: 'owner' }).returning('id');
  const id = typeof result[0] === 'object' ? result[0].id : result[0];
  return db('admins').where({ id }).first();
}

function labelForField(field) {
  return {
    playerId: 'Player/User ID',
    serverId: 'Server ID',
    telegramUsername: 'Telegram username'
  }[field] || field;
}


