import rateLimit from 'express-rate-limit';
import { requireTelegramWebApp } from '../api/auth.js';
import { getRedis, generateCacheKey } from '../config/redis.js';
import { isConfiguredAdmin } from '../config/env.js';

// Redis-backed rate limiter (fallback to memory if Redis not available)
export const createRateLimiter = (options = {}) => {
  const {
    windowMs = 15 * 60 * 1000, // 15 minutes
    max = 100, // Limit each IP to 100 requests per windowMs
    message = 'Too many requests, please try again later',
    keyPrefix = 'ratelimit',
    skipSuccessfulRequests = false,
    skipFailedRequests = false
  } = options;

  const redis = getRedis();

  // Check if Redis is real (not mock)
  const isRealRedis = redis && typeof redis.incr === 'function' && !redis.constructor.name.includes('Map');

  if (isRealRedis) {
    return rateLimit({
      windowMs,
      max,
      standardHeaders: true,
      legacyHeaders: false,
      message,
      validate: { trustProxy: false }, // Disable trust proxy validation
      skipSuccessfulRequests,
      skipFailedRequests,
      handler: async (req, res) => {
        // Log rate limit violations
        console.warn(`Rate limit exceeded: ${req.ip} - ${req.method} ${req.path}`);
        res.status(429).json({
          error: 'Too many requests',
          message,
          retryAfter: Math.ceil(windowMs / 1000)
        });
      },
      store: {
        async increment(key) {
          const redisKey = generateCacheKey(keyPrefix, key);
          const current = await redis.incr(redisKey);
          if (current === 1) {
            await redis.expire(redisKey, Math.ceil(windowMs / 1000));
          }
          return { current, resetTime: Date.now() + windowMs };
        },
        async decrement(key) {
          const redisKey = generateCacheKey(keyPrefix, key);
          await redis.decr(redisKey);
        },
        async resetKey(key) {
          const redisKey = generateCacheKey(keyPrefix, key);
          await redis.del(redisKey);
        }
      }
    });
  }

  // Fallback to memory store
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message,
    validate: { trustProxy: false }, // Disable trust proxy validation
    skipSuccessfulRequests,
    skipFailedRequests,
    handler: async (req, res) => {
      console.warn(`Rate limit exceeded: ${req.ip} - ${req.method} ${req.path}`);
      res.status(429).json({
        error: 'Too many requests',
        message,
        retryAfter: Math.ceil(windowMs / 1000)
      });
    }
  });
};

// General API rate limiter
export const apiRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: 'Too many API requests, please try again later'
});

// Strict rate limiter for payment operations
export const paymentRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  message: 'Too many payment requests, please try again later',
  keyPrefix: 'payment',
  skipSuccessfulRequests: false
});

// Rate limiter for order creation
export const orderRateLimit = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 10,
  message: 'Too many order requests, please slow down',
  keyPrefix: 'order',
  skipSuccessfulRequests: false
});

// Rate limiter for admin operations
export const adminRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 200,
  message: 'Too many admin requests, please try again later',
  keyPrefix: 'admin'
});

// Rate limiter for authentication attempts
export const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  message: 'Too many authentication attempts, please try again later',
  keyPrefix: 'auth',
  skipFailedRequests: false
});

// Rate limiter for broadcast messages
export const broadcastRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  message: 'Too many broadcast messages, please wait before sending another',
  keyPrefix: 'broadcast'
});

// Idempotency key middleware
export const checkIdempotency = (req, res, next) => {
  const idempotencyKey = req.headers['x-idempotency-key'];
  
  if (!idempotencyKey) {
    return res.status(400).json({ error: 'Idempotency key is required' });
  }
  
  // In production, check Redis/database for existing request with same key
  // For now, just pass through
  req.idempotencyKey = idempotencyKey;
  next();
};

// Payment security middleware
export const requirePaymentAuth = (req, res, next) => {
  requireTelegramWebApp(req, res, next);
};

// Click signature validation middleware
export const validateClickSignature = (req, res, next) => {
  const { sign } = req.body;
  
  if (!sign) {
    return res.status(400).json({ error: 'Signature is required' });
  }
  
  // Signature validation is done in the service
  next();
};
