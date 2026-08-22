import { db } from '../db/connection.js';
import { env, isConfiguredAdmin } from '../config/env.js';
import { broadcastAdminEvent } from '../utils/ws.js';

let botInstance = null;

export function setBotInstance(bot) {
  botInstance = bot;
}

/**
 * Notify admins about a new order
 * @param {Object} order - Order object
 * @param {Object} product - Product object
 */
export async function notifyAdminsAboutNewOrder(order, product) {
  console.log('=== ORDER NOTIFICATION CALLED ===');
  console.log('Bot instance exists:', !!botInstance);
  
  if (!botInstance) {
    console.error('❌ Bot instance not set for notifications');
    return;
  }

  try {
    // Get order statistics
    const activeOrders = await db('orders').where({ status: 'pending' }).count('* as count').first();
    const totalOrders = await db('orders').count('* as count').first();
    
    const activeCount = activeOrders.count || 0;
    const totalCount = totalOrders.count || 0;
    
    console.log('Active orders:', activeCount);
    console.log('Total orders:', totalCount);
    
    // Broadcast via WebSockets to open admin panels
    broadcastAdminEvent('new_order', {
      id: order.id,
      public_id: order.public_id,
      product_name: product.name,
      amount: order.amount,
      active_count: activeCount
    });
    
    // Get configured admin IDs
    const adminRecords = await db('admins').select('telegram_id');
    const adminIds = adminRecords.map(a => a.telegram_id);

    if (env.adminTelegramIds && Array.isArray(env.adminTelegramIds)) {
      adminIds.push(...env.adminTelegramIds);
    }

    const uniqueAdminIds = [...new Set(adminIds)];

    if (uniqueAdminIds.length === 0) {
      console.warn('No admin IDs configured for order notifications');
      return;
    }

    console.log('Admin IDs to notify:', uniqueAdminIds);

    // Format amount
    const formattedAmount = new Intl.NumberFormat('uz-UZ').format(order.amount);

    // Create message
    const message = `🛒 New Order

🆔 ${order.public_id}
💵 ${formattedAmount} so'm
📦 ${product.title || 'Product'}
👤 User ID: ${order.user_id}

📊 Statistika:
⏳ Active orders: ${activeCount}
📦 Total orders: ${totalCount}`;

    // Send to each admin
    for (const adminId of uniqueAdminIds) {
      try {
        console.log(`Sending order notification to admin ${adminId}`);
        await botInstance.telegram.sendMessage(adminId, message, {
          parse_mode: 'HTML'
        });
        console.log(`✅ Order notification sent to admin ${adminId}`);
      } catch (error) {
        console.error(`❌ Failed to notify admin ${adminId}:`, error.message);
      }
    }

    console.log(`Order #${order.id} notification sent to ${uniqueAdminIds.length} admins`);
  } catch (error) {
    console.error('Error sending order notification:', error);
    console.error('Error stack:', error.stack);
  }
}

/**
 * Notify admins about a new manual deposit
 * @param {Object} deposit - Deposit object
 * @param {Object} user - User object
 */
export async function notifyAdminsAboutDeposit(deposit, user) {
  console.log('=== NOTIFICATION SERVICE CALLED ===');
  console.log('Bot instance exists:', !!botInstance);
  console.log('Bot instance type:', botInstance ? botInstance.constructor.name : 'null');
  
  if (!botInstance) {
    console.error('❌ Bot instance not set for notifications');
    console.error('This means the bot was not initialized or setBotInstance was not called');
    return;
  }

  try {
    console.log('Notifying admins about deposit:', deposit.id, 'for user:', user?.telegram_id);
    
    // Broadcast via WebSockets to open admin panels
    broadcastAdminEvent('new_deposit', {
      id: deposit.id,
      username: user?.username || user?.first_name || 'Noma\'lum',
      amount: deposit.amount
    });

    // Get configured admin IDs
    const adminRecords = await db('admins').select('telegram_id');
    const adminIds = adminRecords.map(a => a.telegram_id);

    // Also include env.adminTelegramIds if configured
    if (env.adminTelegramIds && Array.isArray(env.adminTelegramIds)) {
      adminIds.push(...env.adminTelegramIds);
    }

    // Remove duplicates
    const uniqueAdminIds = [...new Set(adminIds)];

    if (uniqueAdminIds.length === 0) {
      console.warn('No admin IDs configured for deposit notifications');
      return;
    }

    console.log('Admin IDs to notify:', uniqueAdminIds);

    // Format amount
    const formattedAmount = new Intl.NumberFormat('uz-UZ').format(deposit.amount);

    // Create message
    const message = `💰 Yangi Depozit

🆔 #${deposit.id}
👤 ${user?.username || user?.first_name || 'Noma\'lum'}
💵 ${formattedAmount} so'm
${deposit.receipt_image ? '📷 Chek yuklangan' : ''}`;

    // Send to each admin
    for (const adminId of uniqueAdminIds) {
      try {
        console.log(`=== SENDING TO ADMIN ${adminId} ===`);
        
        if (deposit.receipt_image) {
          // If image is relative, make it absolute or ensure it's accessible
          let imageUrl = deposit.receipt_image;
          if (imageUrl.startsWith('/')) {
            imageUrl = `${env.publicUrl}${imageUrl}`;
          }

          await botInstance.telegram.sendPhoto(adminId, imageUrl, {
            caption: message,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '✅ Tasdiqlash', callback_data: `deposit_approve:${deposit.id}` },
                  { text: '❌ Rad etish', callback_data: `deposit_reject:${deposit.id}` }
                ],
                [
                  { text: '✏️ Summani o\'zgartirish', callback_data: `deposit_edit:${deposit.id}` }
                ]
              ]
            }
          });
        } else {
          await botInstance.telegram.sendMessage(adminId, message, {
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '✅ Tasdiqlash', callback_data: `deposit_approve:${deposit.id}` },
                  { text: '❌ Rad etish', callback_data: `deposit_reject:${deposit.id}` }
                ]
              ]
            }
          });
        }
        console.log(`✅ Notification sent to admin ${adminId}`);
      } catch (error) {
        console.error(`❌ Failed to notify admin ${adminId}:`, error.message);
        console.error(`Full error:`, error);
        console.error(`Error code:`, error.code);
        console.error(`Error response:`, error.response);
        // Try sending without photo as fallback
        try {
          console.log('Attempting fallback text notification...');
          await botInstance.telegram.sendMessage(adminId, message, {
            parse_mode: 'HTML'
          });
          console.log(`✅ Fallback text notification sent to admin ${adminId}`);
        } catch (fallbackError) {
          console.error(`❌ Fallback also failed for admin ${adminId}:`, fallbackError.message);
          console.error(`Fallback error:`, fallbackError);
        }
      }
    }

    console.log(`Deposit #${deposit.id} notification process completed for ${uniqueAdminIds.length} admins`);
  } catch (error) {
    console.error('Error sending deposit notification:', error);
    console.error('Error stack:', error.stack);
  }
}

/**
 * Notify user about deposit status change
 * @param {number} telegramId - User's Telegram ID
 * @param {Object} deposit - Deposit object
 * @param {string} status - New status
 */
export async function notifyUserAboutDeposit(telegramId, deposit, status) {
  if (!botInstance) {
    console.error('Bot instance not set for notifications');
    return;
  }

  try {
    const formattedAmount = new Intl.NumberFormat('uz-UZ').format(deposit.amount);
    
    let message = '';
    
    if (status === 'paid') {
      message = `
✅ <b>Depozit Tasdiqlandi!</b>

💵 <b>Summa:</b> ${formattedAmount} so'm
🆔 <b>Order ID:</b> #${deposit.id}
📅 <b>Sana:</b> ${new Date().toLocaleString('uz-UZ')}

Balansingizga qo'shildi!
      `.trim();
    } else if (status === 'rejected') {
      message = `
❌ <b>Depozit Bekor Qilindi</b>

💵 <b>Summa:</b> ${formattedAmount} so'm
🆔 <b>Order ID:</b> #${deposit.id}
📅 <b>Sana:</b> ${new Date().toLocaleString('uz-UZ')}

Iltimos, qayta urinib ko'ring.
      `.trim();
    }

    if (message) {
      await botInstance.telegram.sendMessage(telegramId, message, { parse_mode: 'HTML' });
    }
  } catch (error) {
    console.error('Error sending user notification:', error);
  }
}

/**
 * Notify user about order status change
 * @param {number} telegramId - User's Telegram ID
 * @param {Object} order - Order object
 * @param {Object} product - Product object
 */
export async function notifyUserAboutOrderStatus(telegramId, order, product) {
  if (!botInstance) return;

  try {
    const statusEmoji = {
      'pending': '⏳',
      'processing': '⚙️',
      'success': '✅',
      'failed': '❌',
      'refunded': '💰'
    };

    const statusText = {
      'pending': 'Kutilmoqda',
      'processing': 'Bajarilmoqda',
      'success': 'Muvaffaqiyatli yakunlandi',
      'failed': 'Xatolik yuz berdi',
      'refunded': 'Pul qaytarildi'
    };

    const emoji = statusEmoji[order.status] || '🔔';
    const text = statusText[order.status] || order.status;

    const message = `
${emoji} <b>Buyurtma holati o'zgardi!</b>

🆔 <b>ID:</b> <code>${order.public_id}</code>
📦 <b>Mahsulot:</b> ${product?.name || 'Mahsulot'}
📊 <b>Holati:</b> ${text}
📅 <b>Sana:</b> ${new Date(order.updated_at).toLocaleString('uz-UZ')}

${order.status === 'success' ? '✨ Xaridingiz uchun rahmat!' : ''}
${order.status === 'failed' ? `⚠️ Sabab: ${order.error_message || 'Noma\'lum'}` : ''}
    `.trim();

    await botInstance.telegram.sendMessage(telegramId, message, { parse_mode: 'HTML' });
  } catch (error) {
    console.error(`Failed to notify user ${telegramId} about order ${order.public_id}:`, error.message);
  }
}
