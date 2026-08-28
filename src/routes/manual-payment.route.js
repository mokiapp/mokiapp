import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { env } from '../config/env.js';
import { verifyTelegramInitData } from '../api/auth.js';
import { ensureUser } from '../services/users.js';
import { PaymentMethod } from '../models/PaymentMethod.js';
import { db } from '../db/connection.js';
import { nanoid } from 'nanoid';

// File upload setup (disk storage for serving later)
const uploadDir = path.join(process.cwd(), 'public', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, `receipt-${nanoid()}.jpg`)
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Faqat rasm fayllari qabul qilinadi'));
    cb(null, true);
  },
});

async function getPaymentCards() {
  return await PaymentMethod.getAllActive();
}

export default function manualPaymentRouter(bot) {
  const router = express.Router();

  router.get('/payment-cards', async (req, res) => {
    try {
      const cards = await getPaymentCards();
      res.json({ cards });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Xatolik yuz berdi' });
    }
  });

  router.post('/manual-deposit', upload.single('receipt_image'), async (req, res) => {
    try {
      const { card_id, amount } = req.body;
      const file = req.file;
      const initData = req.headers['x-telegram-init-data'] || '';

      if (!file) return res.status(400).json({ error: 'Chek rasmi yuklanmadi' });

      const amountNum = Number(amount);
      if (!amountNum || amountNum < env.minDeposit) {
        return res.status(400).json({ error: `Minimal summa ${env.minDeposit} so'm` });
      }
      if (!card_id) return res.status(400).json({ error: 'Karta tanlanmagan' });

      const cards = await getPaymentCards();
      const card = cards.find(c => c.id == card_id);
      if (!card) return res.status(400).json({ error: 'Karta topilmadi' });

      const parsedAuth = verifyTelegramInitData(initData);
      if (!parsedAuth || !parsedAuth.user) {
        return res.status(401).json({ error: "Avtorizatsiyadan o'tilmadi" });
      }
      const telegramUser = parsedAuth.user;
      const user = await ensureUser(telegramUser);

      // Build public URL for the uploaded receipt
      const receiptPublicUrl = `${env.publicUrl.replace(/\/$/, '')}/uploads/${file.filename}`;

      // Save deposit to the `deposits` table (NEW system used by admin panel)
      const [deposit] = await db('deposits')
        .insert({
          user_id: user.id,
          amount: amountNum,
          currency: env.currency || 'UZS',
          payment_method: 'manual',
          status: 'pending',
          receipt_image: receiptPublicUrl,
          card_info: JSON.stringify({
            cardNumber: card.cardNumber,
            cardHolder: card.cardHolder || 'BYZEN',
            bank: card.bankName
          }),
          created_at: new Date(),
          updated_at: new Date()
        })
        .returning('*');

      const depositId = deposit?.id || (await db('deposits').where({ user_id: user.id }).orderBy('created_at', 'desc').first())?.id;

      // Send photo with inline buttons to each admin
      const caption =
        `🧾 <b>Yangi manual to'lov</b>\n\n` +
        `👤 Foydalanuvchi: ${telegramUser.username ? '@' + telegramUser.username : telegramUser.first_name} (ID: <code>${telegramUser.id}</code>)\n` +
        `💳 Karta: <code>${card.cardNumber}</code> (${card.bankName})\n` +
        `💰 Summa: <b>${amountNum.toLocaleString('uz-UZ')} so'm</b>\n` +
        `🆔 So'rov ID: <code>#${depositId}</code>`;

      const inlineKeyboard = [
        [
          { text: '✅ Tasdiqlash', callback_data: `deposit_approve:${depositId}` },
          { text: '❌ Rad etish', callback_data: `deposit_reject:${depositId}` },
        ],
        [
          { text: '✏️ Boshqa summa', callback_data: `deposit_edit:${depositId}` }
        ]
      ];

      const adminIds = [
        ...env.adminTelegramIds,
        ...(await db('admins').select('telegram_id')).map(a => a.telegram_id)
      ];
      const uniqueAdminIds = [...new Set(adminIds)];

      for (const adminId of uniqueAdminIds) {
        try {
          // Use { source: file.path } to upload the local file directly, 
          // avoiding issues with localhost or inaccessible public URLs.
          await bot.telegram.sendPhoto(
            adminId,
            { source: file.path },
            {
              caption,
              parse_mode: 'HTML',
              reply_markup: { inline_keyboard: inlineKeyboard }
            }
          );
        } catch (sendErr) {
          console.error(`Admin ${adminId} ga yuborishda xatolik:`, sendErr.message);
        }
      }

      // Notify user
      try {
        await bot.telegram.sendMessage(
          telegramUser.id,
          `🧾 To'lov so'rovingiz qabul qilindi.\n💰 Summa: ${amountNum.toLocaleString('uz-UZ')} so'm\n\nAdmin tasdiqlashini kuting (odatda 5-15 daqiqa).`
        );
      } catch (e) {
        console.warn('Foydalanuvchiga xabar yuborilmadi:', e.message);
      }

      res.json({ success: true, depositId });
    } catch (err) {
      console.error('Manual payment xatoligi:', err);
      res.status(500).json({ error: "Xato: " + (err.message || err.toString()) });
    }
  });

  return router;
}

