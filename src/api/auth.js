import crypto from 'node:crypto';
import { env, isConfiguredAdmin } from '../config/env.js';
import { db } from '../db/connection.js';
import { ensureUser } from '../services/users.js';
import { getAdminPermissions } from '../services/roles.js';

export function requireAdminApi(req, res, next) {
  if (!env.adminApiToken) return res.status(500).json({ error: 'ADMIN_API_TOKEN is not configured' });
  if (req.header('x-admin-token') !== env.adminApiToken) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  return next();
}

export async function requireTelegramWebApp(req, res, next) {
  const initData = req.header('x-telegram-init-data') || req.query.initData;
  if (!initData) return res.status(401).json({ error: 'Missing Telegram init data' });

  const parsed = verifyTelegramInitData(initData);
  if (!parsed?.user) return res.status(401).json({ error: 'Invalid Telegram init data' });

  req.telegramUser = parsed.user;
  req.user = await ensureUser(parsed.user);
  return next();
}

export async function requireAdminWebApp(req, res, next) {
  try {
    const initData = req.header('x-telegram-init-data') || req.query.initData;
    if (!initData) return res.status(401).json({ error: 'Missing Telegram init data' });

    const parsed = verifyTelegramInitData(initData);
    if (!parsed?.user) return res.status(401).json({ error: 'Invalid Telegram init data' });

    req.telegramUser = parsed.user;
    req.user = await ensureUser(parsed.user);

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
  if (!initData) return { error: 'No initData' };

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return { error: 'No hash' };
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(env.botToken).digest();
  const calculated = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  if (!crypto.timingSafeEqual(Buffer.from(calculated), Buffer.from(hash))) return { error: 'Hash mismatch: calc=' + calculated + ' hash=' + hash };

  const authDate = parseInt(params.get('auth_date') || '0', 10);
  const now = Math.floor(Date.now() / 1000);
  
  // Reject if older than 24 hours (86400 seconds)
  if (now - authDate > 86400) {
    return { error: 'Auth date expired' };
  }

  const userRaw = params.get('user');
  return {
    user: userRaw ? JSON.parse(userRaw) : null,
    authDate: authDate
  };
}
