import crypto from 'node:crypto';
import { env, isConfiguredAdmin } from '../config/env.js';
import { db } from '../db/connection.js';
import { ensureUser } from '../services/users.js';
import { getAdminPermissions } from '../services/roles.js';
import { getSessionUser, parseCookies, SESSION_COOKIE_NAME } from '../services/magicAuth.js';

export async function authenticateRequest(req) {
  const cookies = parseCookies(req.headers?.cookie);
  const rawSessionToken = cookies[SESSION_COOKIE_NAME];
  if (rawSessionToken) {
    const sessionAuth = await getSessionUser(rawSessionToken);
    if (sessionAuth?.user) {
      const { user, session } = sessionAuth;
      return {
        user,
        session,
        authMethod: 'session',
        telegramUser: {
          id: Number(user.telegram_id),
          username: user.username || undefined,
          first_name: user.first_name || undefined,
          last_name: user.last_name || undefined
        }
      };
    }
  }

  const initData = req.header?.('x-telegram-init-data') || req.headers?.['x-telegram-init-data'] || req.query?.initData;
  if (!initData) return null;

  const parsed = verifyTelegramInitData(initData);
  if (!parsed?.user) return null;

  const user = await ensureUser(parsed.user);
  return {
    user,
    session: null,
    authMethod: 'telegram',
    telegramUser: parsed.user
  };
}

export function requireAdminApi(req, res, next) {
  if (!env.adminApiToken) return res.status(500).json({ error: 'ADMIN_API_TOKEN is not configured' });
  if (req.header('x-admin-token') !== env.adminApiToken) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  return next();
}

export async function requireTelegramWebApp(req, res, next) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth?.user) {
      return res.status(401).json({ error: 'Avtorizatsiyadan o\'tilmadi. Bot orqali saytga kiring.' });
    }

    req.telegramUser = auth.telegramUser;
    req.user = auth.user;
    req.authMethod = auth.authMethod;
    req.sessionRecord = auth.session;
    return next();
  } catch (error) {
    return next(error);
  }
}

export async function requireAdminWebApp(req, res, next) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth?.user) {
      return res.status(401).json({ error: 'Avtorizatsiyadan o\'tilmadi. Bot orqali saytga kiring.' });
    }

    req.telegramUser = auth.telegramUser;
    req.user = auth.user;
    req.authMethod = auth.authMethod;
    req.sessionRecord = auth.session;

    const telegramId = String(req.user.telegram_id);
    const dbAdmin = await db('admins').where({ telegram_id: telegramId }).first();

    if (!isConfiguredAdmin(req.user.telegram_id) && !dbAdmin) {
      return res.status(403).json({ error: 'Admin only' });
    }

    req.adminRecord = dbAdmin;
    req.isAdmin = true;

    // Fetch permissions
    if (isConfiguredAdmin(req.user.telegram_id)) {
      req.adminPermissions = ['*']; // Super admin has all permissions
    } else {
      req.adminPermissions = await getAdminPermissions(dbAdmin.id);
    }

    return next();
  } catch (error) {
    console.error('Admin auth error:', error);
    return next(error);
  }
}

export async function requireAdminAccess(req, res, next) {
  const token = req.header('x-admin-token');
  if (env.adminApiToken && token === env.adminApiToken) {
    req.adminPermissions = ['*']; // API token has full access
    return next();
  }
  return requireAdminWebApp(req, res, next);
}

export function requirePermission(permission) {
  return (req, res, next) => {
    const perms = req.adminPermissions || [];
    
    // Super admin has all permissions
    if (perms.includes('*')) {
      return next();
    }
    
    // Check for exact match
    if (perms.includes(permission)) {
      return next();
    }
    
    // Check for wildcard match (e.g. users.* matches users.view)
    for (const p of perms) {
      if (p.endsWith('*')) {
        const prefix = p.slice(0, -1);
        if (permission.startsWith(prefix)) {
          return next();
        }
      }
    }
    
    return res.status(403).json({ error: 'Permission denied' });
  };
}

export function verifyTelegramInitData(initData) {
  if (!initData) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(env.botToken).digest();
  const calculated = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  if (!crypto.timingSafeEqual(Buffer.from(calculated), Buffer.from(hash))) return null;

  const authDate = parseInt(params.get('auth_date') || '0', 10);
  const now = Math.floor(Date.now() / 1000);
  
  // Reject if older than 24 hours (86400 seconds)
  if (now - authDate > 86400) {
    return null;
  }

  const userRaw = params.get('user');
  return {
    user: userRaw ? JSON.parse(userRaw) : null,
    authDate: authDate
  };
}
