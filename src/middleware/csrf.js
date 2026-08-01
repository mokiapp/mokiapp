import crypto from 'crypto';
import { getRedis, generateCacheKey } from '../config/redis.js';

/**
 * Generate CSRF token
 * @returns {string} CSRF token
 */
export function generateCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Validate CSRF token
 * @param {string} token - Token to validate
 * @param {string} storedToken - Stored token for comparison
 * @returns {boolean} Valid or not
 */
export function validateCsrfToken(token, storedToken) {
  if (!token || !storedToken) return false;
  return crypto.timingSafeEqual(
    Buffer.from(token, 'hex'),
    Buffer.from(storedToken, 'hex')
  );
}

/**
 * CSRF protection middleware
 * For Telegram WebApp, we use a simplified CSRF approach
 * since the main authentication is via Telegram's initData
 */
export const csrfProtection = async (req, res, next) => {
  // Skip CSRF for GET, HEAD, OPTIONS requests
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  // Skip CSRF for Telegram WebApp authenticated requests
  // They are already protected by Telegram's signature verification
  if (req.telegramUser) {
    return next();
  }

  // For other requests, check CSRF token
  const token = req.headers['x-csrf-token'] || req.body._csrf;
  const sessionId = req.sessionID || req.ip;

  const redis = getRedis();
  if (redis) {
    const storedToken = await redis.get(generateCacheKey('csrf', sessionId));
    
    if (!validateCsrfToken(token, storedToken)) {
      return res.status(403).json({ error: 'Invalid CSRF token' });
    }
  } else {
    // Fallback: skip CSRF if Redis is not available
    // In production, you should implement a fallback store
    return next();
  }

  next();
};

/**
 * CSRF token generation middleware
 * Adds CSRF token to response for state-changing operations
 */
export const csrfToken = async (req, res, next) => {
  const sessionId = req.sessionID || req.ip;
  const token = generateCsrfToken();

  const redis = getRedis();
  if (redis) {
    await redis.set(generateCacheKey('csrf', sessionId), token, 'EX', 3600); // 1 hour expiration
  }

  res.locals.csrfToken = token;
  res.setHeader('X-CSRF-Token', token);
  next();
};

/**
 * Double-submit cookie pattern for CSRF protection
 * This is an alternative approach that doesn't require server-side state
 */
export const doubleSubmitCookie = (req, res, next) => {
  // Skip for GET, HEAD, OPTIONS
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  // Skip for Telegram WebApp authenticated requests
  if (req.telegramUser) {
    return next();
  }

  const cookieToken = req.cookies?.csrf_token;
  const headerToken = req.headers['x-csrf-token'];

  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    return res.status(403).json({ error: 'CSRF token mismatch' });
  }

  next();
};

/**
 * Generate and set CSRF cookie
 */
export const setCsrfCookie = (req, res, next) => {
  const token = generateCsrfToken();
  
  res.cookie('csrf_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 3600000 // 1 hour
  });

  res.locals.csrfToken = token;
  next();
};
