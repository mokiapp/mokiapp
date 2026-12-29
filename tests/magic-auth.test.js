import request from 'supertest';
import { jest, describe, beforeAll, afterAll, test, expect } from '@jest/globals';
import { migrate } from '../src/db/migrate.js';
import { db, closeDb } from '../src/db/connection.js';
import { createServer } from '../src/server.js';
import { createStartKeyboard } from '../src/bot/start.js';
import { adminMenu, mainMenu } from '../src/bot/keyboards.js';
import {
  attachMagicMessageMeta,
  consumeMagicLoginToken,
  createMagicLoginToken,
  hashToken,
  sanitizeRedirect,
  sendMagicLoginMessage,
  SESSION_COOKIE_NAME
} from '../src/services/magicAuth.js';

describe('Magic Link External Browser Auth', () => {
  let app;
  let mockBot;
  let testUser;
  const testTelegramId = `test_magic_${Date.now()}`;

  beforeAll(async () => {
    await migrate();

    const inserted = await db('users')
      .insert({
        telegram_id: testTelegramId,
        username: 'magic_tester',
        first_name: 'Magic',
        referral_code: `MGT${Date.now().toString().slice(-5)}`
      })
      .returning('id');
    const userId = typeof inserted[0] === 'object' ? inserted[0].id : inserted[0];
    testUser = await db('users').where({ id: userId }).first();

    mockBot = {
      botInfo: { username: 'byzen_test_bot' },
      telegram: {
        sendMessage: jest.fn().mockResolvedValue({
          chat: { id: 123456789 },
          message_id: 777
        }),
        deleteMessage: jest.fn().mockResolvedValue(true)
      },
      launch: jest.fn(),
      stop: jest.fn()
    };

    app = createServer(mockBot);
  });

  afterAll(async () => {
    if (testUser) {
      await db('user_sessions').where({ user_id: testUser.id }).del();
      await db('magic_login_tokens').where({ user_id: testUser.id }).del();
      await db('users').where({ id: testUser.id }).del();
    }
    await closeDb();
  });

  test('bot keyboards use callback buttons instead of Telegram Mini App web_app', () => {
    const startMarkup = createStartKeyboard('https://example.com/app', {
      primaryButtonText: '🛍 Xaridni Boshlash',
      channelUrl: 'https://t.me/byzen_news',
      channelButtonText: '📢 Yangiliklar'
    });
    expect(startMarkup.inline_keyboard[0][0]).toEqual({
      text: '🛍 Xaridni Boshlash',
      callback_data: 'auth:magic_login'
    });
    expect(startMarkup.inline_keyboard[0][0].web_app).toBeUndefined();

    const mainMarkup = mainMenu();
    expect(mainMarkup.reply_markup.inline_keyboard[0][0].callback_data).toBe('auth:magic_login');
    expect(mainMarkup.reply_markup.inline_keyboard[0][0].web_app).toBeUndefined();

    const adminMarkup = adminMenu();
    expect(adminMarkup.reply_markup.inline_keyboard[0][0].callback_data).toBe('auth:magic_admin');
    expect(adminMarkup.reply_markup.inline_keyboard[0][0].web_app).toBeUndefined();
  });

  test('sanitizeRedirect blocks external redirects', () => {
    expect(sanitizeRedirect('/app')).toBe('/app');
    expect(sanitizeRedirect('/app#admin')).toBe('/app#admin');
    expect(sanitizeRedirect('/app?tab=balance')).toBe('/app?tab=balance');
    expect(sanitizeRedirect('https://evil.example')).toBe('/app');
    expect(sanitizeRedirect('//evil.example')).toBe('/app');
  });

  test('sendMagicLoginMessage sends formatted message and stores chat/message metadata', async () => {
    const res = await sendMagicLoginMessage({
      telegram: mockBot.telegram,
      chatId: 123456789,
      user: testUser,
      redirectTo: '/app'
    });

    expect(mockBot.telegram.sendMessage).toHaveBeenCalled();
    const [chatId, text, options] = mockBot.telegram.sendMessage.mock.calls[0];
    expect(chatId).toBe(123456789);
    expect(text).toContain('10 daqiqa');
    expect(text).toContain('bir marta');
    expect(text).toContain('avtomatik o\'chadi');
    expect(options.parse_mode).toBe('HTML');

    const row = await db('magic_login_tokens').where({ id: res.tokenId }).first();
    expect(row.chat_id).toBe('123456789');
    expect(row.message_id).toBe(777);
  });

  test('GET /auth/magic ignores preview bots, logs in browser once, auto-deletes message, and rejects reuse', async () => {
    const { id: tokenId, rawToken } = await createMagicLoginToken({
      userId: testUser.id,
      telegramId: testUser.telegram_id,
      redirectTo: '/app#admin'
    });
    await attachMagicMessageMeta(tokenId, { chatId: '987654321', messageId: 888 });

    // 1) Preview crawler must NOT consume the token
    const previewRes = await request(app)
      .get(`/auth/magic?token=${rawToken}`)
      .set('User-Agent', 'TelegramBot (like TwitterBot)');
    expect(previewRes.status).toBe(200);

    // 2) Real browser consumes token, gets HttpOnly session cookie, deletes TG message, redirects
    const loginRes = await request(app)
      .get(`/auth/magic?token=${rawToken}`)
      .set('User-Agent', 'Mozilla/5.0 Chrome/126.0.0.0 Safari/537.36');

    expect(loginRes.status).toBe(302);
    expect(loginRes.headers.location).toBe('/app#admin');
    const setCookieHeader = loginRes.headers['set-cookie']?.[0] || '';
    expect(setCookieHeader).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookieHeader).toContain('HttpOnly');
    expect(mockBot.telegram.deleteMessage).toHaveBeenCalledWith('987654321', 888);

    const sessionCookie = setCookieHeader.split(';')[0];

    // 3) Reusing the same magic link fails with 410
    const reuseRes = await request(app)
      .get(`/auth/magic?token=${rawToken}`)
      .set('User-Agent', 'Mozilla/5.0');
    expect(reuseRes.status).toBe(410);
    expect(reuseRes.text).toContain('allaqachon ishlatilgan');

    // 4) Session cookie authenticates /api/me and user endpoints
    const meRes = await request(app).get('/api/me').set('Cookie', sessionCookie);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.telegram_id).toBe(testTelegramId);
    expect(meRes.body.authMethod).toBe('session');

    const ordersRes = await request(app).get('/api/me/orders').set('Cookie', sessionCookie);
    expect(ordersRes.status).toBe(200);

    const configRes = await request(app).get('/api/config');
    expect(configRes.status).toBe(200);
    expect(configRes.body.botUsername).toBe('byzen_test_bot');

    // 5) Logout revokes session
    const logoutRes = await request(app).post('/api/auth/logout').set('Cookie', sessionCookie);
    expect(logoutRes.status).toBe(200);

    const afterLogoutRes = await request(app).get('/api/me').set('Cookie', sessionCookie);
    expect(afterLogoutRes.status).toBe(401);
  });

  test('GET /auth/magic rejects expired and invalid tokens', async () => {
    const { id: expiredId, rawToken: expiredToken } = await createMagicLoginToken({
      userId: testUser.id,
      telegramId: testUser.telegram_id
    });
    await db('magic_login_tokens')
      .where({ id: expiredId })
      .update({ expires_at_ms: Date.now() - 1000 });

    const expiredRes = await request(app)
      .get(`/auth/magic?token=${expiredToken}`)
      .set('User-Agent', 'Mozilla/5.0');
    expect(expiredRes.status).toBe(410);
    expect(expiredRes.text).toContain('muddati tugagan');

    const invalidRes = await request(app)
      .get('/auth/magic?token=not-a-valid-token')
      .set('User-Agent', 'Mozilla/5.0');
    expect(invalidRes.status).toBe(400);

    const directConsume = await consumeMagicLoginToken(expiredToken);
    expect(directConsume.ok).toBe(false);
    expect(directConsume.reason).toBe('expired');

    const row = await db('magic_login_tokens').where({ id: expiredId }).first();
    expect(row.token_hash).toBe(hashToken(expiredToken));
  });

  test('unauthenticated /api/me returns 401', async () => {
    const res = await request(app).get('/api/me');
    expect(res.status).toBe(401);
  });
});
