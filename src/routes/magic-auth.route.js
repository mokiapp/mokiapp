import express from 'express';
import rateLimit from 'express-rate-limit';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  consumeMagicLoginToken,
  getSessionUser,
  isHttpsRequest,
  parseCookies,
  revokeSession,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS
} from '../services/magicAuth.js';
import { logger } from '../utils/logger.js';

const PREVIEW_BOT_UA_RE = /(TelegramBot|WhatsApp|Slackbot|facebookexternalhit|Twitterbot|Discordbot|LinkedInBot|vkShare|bingbot|Googlebot)/i;

function isPrefetchRequest(req) {
  const purpose = String(
    req.headers['purpose'] ||
      req.headers['sec-purpose'] ||
      req.headers['x-purpose'] ||
      req.headers['x-moz'] ||
      ''
  ).toLowerCase();
  return purpose.includes('prefetch') || purpose.includes('preview') || purpose.includes('prerender');
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderStatusPage({ title, heading, description, botUsername, isError = true }) {
  const botHref = botUsername ? `https://t.me/${encodeURIComponent(botUsername.replace(/^@/, ''))}` : null;

  return `<!doctype html>
<html lang="uz">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: radial-gradient(circle at top, #13284f 0%, #07152b 65%);
      color: #f8fafc;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: rgba(15, 29, 58, 0.9);
      border: 1px solid rgba(106, 92, 255, 0.28);
      border-radius: 22px;
      padding: 32px 24px;
      text-align: center;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    }
    .badge {
      width: 64px;
      height: 64px;
      margin: 0 auto 18px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      font-size: 28px;
      background: ${isError ? 'rgba(239, 68, 68, 0.16)' : 'rgba(106, 92, 255, 0.18)'};
      border: 1px solid ${isError ? 'rgba(239, 68, 68, 0.35)' : 'rgba(106, 92, 255, 0.4)'};
    }
    h1 { font-size: 21px; font-weight: 700; margin-bottom: 10px; }
    p { font-size: 14px; line-height: 1.6; color: rgba(248, 250, 252, 0.74); margin-bottom: 24px; }
    .actions { display: flex; flex-direction: column; gap: 10px; }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 13px 18px;
      border-radius: 12px;
      font-size: 15px;
      font-weight: 600;
      text-decoration: none;
      transition: transform 0.15s ease, opacity 0.15s ease;
    }
    .btn:active { transform: scale(0.98); }
    .btn-primary {
      background: linear-gradient(135deg, #6A5CFF, #4B3DFF);
      color: #ffffff;
    }
    .btn-secondary {
      background: rgba(255, 255, 255, 0.08);
      color: #e2e8f0;
      border: 1px solid rgba(255, 255, 255, 0.12);
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="badge">${isError ? '⏳' : '🔗'}</div>
    <h1>${escapeHtml(heading)}</h1>
    <p>${escapeHtml(description)}</p>
    <div class="actions">
      ${botHref ? `<a class="btn btn-primary" href="${botHref}">🤖 Botga qaytish</a>` : ''}
      <a class="btn ${botHref ? 'btn-secondary' : 'btn-primary'}" href="/app">🌐 Saytga o'tish</a>
    </div>
  </main>
</body>
</html>`;
}

function getFailureMessage(reason, banReason) {
  switch (reason) {
    case 'used':
      return {
        status: 410,
        heading: 'Havola allaqachon ishlatilgan',
        description: 'Bu kirish havolasi faqat bir marta ishlaydi. Yangi havola olish uchun Telegram botga qayting va «Xaridni boshlash» tugmasini bosing.'
      };
    case 'expired':
      return {
        status: 410,
        heading: 'Havola muddati tugagan',
        description: 'Kirish havolasi 10 daqiqa amal qiladi. Yangi havola olish uchun Telegram botga qayting va «Xaridni boshlash» tugmasini bosing.'
      };
    case 'banned':
      return {
        status: 403,
        heading: 'Hisobingiz bloklangan',
        description: banReason
          ? `Kirish cheklangan. Sabab: ${banReason}`
          : 'Hisobingiz administrator tomonidan bloklangan.'
      };
    default:
      return {
        status: 400,
        heading: 'Kirish havolasi yaroqsiz',
        description: 'Havola noto\'g\'ri yoki eskirgan. Telegram botdan yangi kirish havolasini oling.'
      };
  }
}

export function createMagicAuthRouter(bot) {
  const router = express.Router();

  const magicAuthLimiter = rateLimit({
    windowMs: 5 * 60 * 1000, // 5 minutes
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      const botUsername = bot?.botInfo?.username || '';
      res.status(429).send(
        renderStatusPage({
          title: 'MOKI — Juda ko\'p urinish',
          heading: 'Juda ko\'p urinish',
          description: 'Qisqa vaqt ichida juda ko\'p so\'rov yuborildi. Iltimos, biroz kutib qayta urinib ko\'ring.',
          botUsername,
          isError: true
        })
      );
    }
  });

  router.get('/auth/magic', magicAuthLimiter, async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Referrer-Policy', 'no-referrer');

      const botUsername = bot?.botInfo?.username || '';
      const userAgent = String(req.headers['user-agent'] || '');

      // Never consume a single-use token on HEAD, prefetch, or automated link-preview requests
      if (req.method === 'HEAD' || PREVIEW_BOT_UA_RE.test(userAgent) || isPrefetchRequest(req)) {
        return res.status(200).send(
          renderStatusPage({
            title: 'MOKI — Saytga kirish',
            heading: 'MOKI — Saytga kirish',
            description: 'Bir martalik kirish havolasi faqat brauzerda ochilganda faollashadi.',
            botUsername,
            isError: false
          })
        );
      }

      const rawToken = typeof req.query.token === 'string' ? req.query.token : '';
      const result = await consumeMagicLoginToken(rawToken);

      // Always delete the magic-link Telegram message if we have its metadata
      if (result.chatId && result.messageId && bot?.telegram?.deleteMessage) {
        bot.telegram
          .deleteMessage(result.chatId, result.messageId)
          .catch((err) => {
            logger.warn(`Failed to auto-delete magic login message ${result.messageId} in chat ${result.chatId}: ${err?.message || err}`);
          });
      }

      if (!result.ok) {
        // If the link was already consumed by this same browser (double-click / refresh),
        // seamlessly send them into the app if their session cookie is already valid.
        if (result.reason === 'used') {
          const cookies = parseCookies(req.headers.cookie);
          const existingSessionToken = cookies[SESSION_COOKIE_NAME];
          if (existingSessionToken) {
            const activeSession = await getSessionUser(existingSessionToken);
            if (activeSession) {
              return res.redirect(302, '/app/');
            }
          }
        }

        const msg = getFailureMessage(result.reason, result.banReason);
        return res.status(msg.status).send(
          renderStatusPage({
            title: `MOKI — ${msg.heading}`,
            heading: msg.heading,
            description: msg.description,
            botUsername,
            isError: true
          })
        );
      }

      const secure = isHttpsRequest(req);
      res.setHeader(
        'Set-Cookie',
        buildSessionCookieHeader(result.sessionToken, {
          secure,
          maxAgeSeconds: Math.floor(SESSION_TTL_MS / 1000)
        })
      );

      const targetUrl = result.redirectTo === '/app' ? '/app/' : (result.redirectTo || '/app/');
      return res.redirect(302, targetUrl);
    } catch (error) {
      return next(error);
    }
  });

  router.get('/auth/logout', async (req, res, next) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const rawSession = cookies[SESSION_COOKIE_NAME];
      if (rawSession) {
        await revokeSession(rawSession);
      }
      res.setHeader('Set-Cookie', buildClearSessionCookieHeader({ secure: isHttpsRequest(req) }));
      res.redirect(302, '/app');
    } catch (error) {
      next(error);
    }
  });

  return router;
}
