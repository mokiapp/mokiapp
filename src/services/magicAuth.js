import crypto from 'node:crypto';
import { db } from '../db/connection.js';
import { env } from '../config/env.js';

export const MAGIC_LINK_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const SESSION_COOKIE_NAME = 'byzen_session';

const STALE_TOKEN_AGE_MS = 24 * 60 * 60 * 1000;

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function sanitizeRedirect(redirectTo) {
  if (typeof redirectTo !== 'string') return '/app';
  const trimmed = redirectTo.trim();
  if (trimmed === '/app' || trimmed.startsWith('/app#') || trimmed.startsWith('/app?')) {
    return trimmed;
  }
  return '/app';
}

export function getPublicBaseUrl() {
  return env.publicUrl.replace(/\/+$/, '').replace(/\/app$/i, '');
}

export function buildMagicLoginUrl(rawToken) {
  return `${getPublicBaseUrl()}/auth/magic?token=${encodeURIComponent(rawToken)}`;
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;

  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

export function isHttpsRequest(req) {
  if (req?.secure) return true;
  const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return forwardedProto === 'https';
}

export function buildSessionCookieHeader(rawSessionToken, { secure = false, maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000) } = {}) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawSessionToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, maxAgeSeconds)}`
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookieHeader({ secure = false } = {}) {
  return buildSessionCookieHeader('', { secure, maxAgeSeconds: 0 });
}

async function cleanupExpiredRecords() {
  const now = Date.now();
  await Promise.all([
    db('magic_login_tokens')
      .where('expires_at_ms', '<', now - STALE_TOKEN_AGE_MS)
      .del(),
    db('user_sessions')
      .where('expires_at_ms', '<', now)
      .orWhereNotNull('revoked_at_ms')
      .del()
  ]);
}

export async function createMagicLoginToken({ userId, telegramId, redirectTo = '/app' }) {
  cleanupExpiredRecords().catch(() => {});

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAtMs = Date.now() + MAGIC_LINK_TTL_MS;

  const inserted = await db('magic_login_tokens')
    .insert({
      token_hash: tokenHash,
      user_id: userId,
      telegram_id: String(telegramId),
      redirect_to: sanitizeRedirect(redirectTo),
      expires_at_ms: expiresAtMs,
      created_at: new Date()
    })
    .returning('id');

  const id = typeof inserted[0] === 'object' ? inserted[0].id : inserted[0];
  return { id, rawToken, expiresAtMs };
}

export async function attachMagicMessageMeta(tokenId, { chatId, messageId }) {
  if (!tokenId || !chatId || !messageId) return;
  await db('magic_login_tokens')
    .where({ id: tokenId })
    .update({
      chat_id: String(chatId),
      message_id: Number(messageId)
    });
}

export async function createUserSession(userId) {
  const rawSessionToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawSessionToken);
  const expiresAtMs = Date.now() + SESSION_TTL_MS;

  await db('user_sessions').insert({
    token_hash: tokenHash,
    user_id: userId,
    expires_at_ms: expiresAtMs,
    created_at: new Date(),
    last_used_at: new Date()
  });

  return { rawSessionToken, expiresAtMs };
}

export async function consumeMagicLoginToken(rawToken) {
  if (typeof rawToken !== 'string' || !/^[a-f0-9]{32,128}$/i.test(rawToken.trim())) {
    return { ok: false, reason: 'invalid' };
  }

  const tokenHash = hashToken(rawToken.trim());
  const now = Date.now();

  const updatedCount = await db('magic_login_tokens')
    .where({ token_hash: tokenHash })
    .whereNull('used_at_ms')
    .andWhere('expires_at_ms', '>', now)
    .update({ used_at_ms: now });

  if (!updatedCount) {
    const existing = await db('magic_login_tokens').where({ token_hash: tokenHash }).first();
    if (!existing) return { ok: false, reason: 'invalid' };
    if (existing.used_at_ms) return { ok: false, reason: 'used' };
    return { ok: false, reason: 'expired' };
  }

  const tokenRow = await db('magic_login_tokens').where({ token_hash: tokenHash }).first();
  if (!tokenRow) return { ok: false, reason: 'invalid' };

  const user = await db('users').where({ id: tokenRow.user_id }).first();
  if (!user) return { ok: false, reason: 'user_not_found' };

  if (user.banned) {
    return {
      ok: false,
      reason: 'banned',
      banReason: user.ban_reason || '',
      chatId: tokenRow.chat_id,
      messageId: tokenRow.message_id
    };
  }

  const { rawSessionToken, expiresAtMs } = await createUserSession(user.id);

  return {
    ok: true,
    user,
    redirectTo: sanitizeRedirect(tokenRow.redirect_to),
    chatId: tokenRow.chat_id,
    messageId: tokenRow.message_id,
    sessionToken: rawSessionToken,
    sessionExpiresAtMs: expiresAtMs
  };
}

export async function getSessionUser(rawSessionToken) {
  if (typeof rawSessionToken !== 'string' || !/^[a-f0-9]{32,128}$/i.test(rawSessionToken.trim())) {
    return null;
  }

  const tokenHash = hashToken(rawSessionToken.trim());
  const session = await db('user_sessions')
    .where({ token_hash: tokenHash })
    .whereNull('revoked_at_ms')
    .andWhere('expires_at_ms', '>', Date.now())
    .first();

  if (!session) return null;

  const user = await db('users').where({ id: session.user_id }).first();
  if (!user || user.banned) return null;

  const lastUsedMs = session.last_used_at ? new Date(session.last_used_at).getTime() : 0;
  if (!lastUsedMs || Date.now() - lastUsedMs > 5 * 60 * 1000) {
    db('user_sessions')
      .where({ id: session.id })
      .update({ last_used_at: new Date() })
      .catch(() => {});
  }

  return { user, session };
}

export async function revokeSession(rawSessionToken) {
  if (typeof rawSessionToken !== 'string' || !rawSessionToken.trim()) return;
  const tokenHash = hashToken(rawSessionToken.trim());
  await db('user_sessions')
    .where({ token_hash: tokenHash })
    .update({ revoked_at_ms: Date.now() });
}

function isNonTelegramButtonUrl(url) {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '0.0.0.0')
    );
  } catch {
    return true;
  }
}

function buildMagicMessageContent(redirectTo) {
  const isAdmin = sanitizeRedirect(redirectTo) === '/app#admin';
  const title = isAdmin
    ? '👑 <b>MOKI Admin — panelga kiring!</b>'
    : '🚀 <b>MOKI — xaridni boshlang!</b>';
  const subtitle = isAdmin
    ? 'Admin panelga <b>bir bosishda</b> kiring — login va parol shart emas 👇'
    : 'Saytga <b>bir bosishda</b> kiring — login va parol shart emas 👇';
  const warning = isAdmin
    ? '⚠️ <i>Havolani hech kimga bermang — u sizning admin akkauntingizga kirish kalitidir.</i>'
    : '⚠️ <i>Havolani hech kimga bermang — u sizning akkauntingizga kirish kalitidir.</i>';

  const html = [
    title,
    '',
    subtitle,
    '',
    '<blockquote>⏳ Havola <b>10 daqiqa</b> amal qiladi',
    '✅ Faqat <b>bir marta</b> ishlaydi',
    '🗑 Kirganingizdan so\'ng bu xabar avtomatik o\'chadi</blockquote>',
    '',
    warning
  ].join('\n');

  const buttonText = isAdmin ? '🔗 Admin Panelga Kirish!' : '🔗 Saytga Kirish!';
  return { html, buttonText };
}

/**
 * Generates a single-use magic login token and sends the login message in Telegram.
 * Stores chat_id and message_id so the message can be auto-deleted after login.
 */
export async function sendMagicLoginMessage({ telegram, chatId, user, redirectTo = '/app' }) {
  const { id: tokenId, rawToken, expiresAtMs } = await createMagicLoginToken({
    userId: user.id,
    telegramId: user.telegram_id,
    redirectTo
  });

  const magicUrl = buildMagicLoginUrl(rawToken);
  const { html, buttonText } = buildMagicMessageContent(redirectTo);

  let sentMsg;
  if (isNonTelegramButtonUrl(magicUrl)) {
    // Local dev URLs (http://localhost) are rejected in Telegram inline URL buttons
    sentMsg = await telegram.sendMessage(chatId, `${html}\n\n🔗 Havola:\n<code>${magicUrl}</code>`, {
      parse_mode: 'HTML',
      disable_web_page_preview: true
    });
  } else {
    try {
      sentMsg = await telegram.sendMessage(chatId, html, {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [[{ text: buttonText, url: magicUrl }]]
        }
      });
    } catch (err) {
      const msg = String(err?.description || err?.message || '');
      if (/BUTTON_URL_INVALID|Wrong HTTP URL/i.test(msg)) {
        sentMsg = await telegram.sendMessage(chatId, `${html}\n\n🔗 Havola:\n<code>${magicUrl}</code>`, {
          parse_mode: 'HTML',
          disable_web_page_preview: true
        });
      } else {
        throw err;
      }
    }
  }

  if (sentMsg?.chat?.id && sentMsg?.message_id) {
    await attachMagicMessageMeta(tokenId, {
      chatId: sentMsg.chat.id,
      messageId: sentMsg.message_id
    });
  }

  return { tokenId, magicUrl, expiresAtMs, message: sentMsg };
}
