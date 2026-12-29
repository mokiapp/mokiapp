import Redis from 'ioredis';
import { env } from './env.js';

let redis = null;

export function getRedis() {
  if (!redis) {
    if (env.redisUrl) {
      redis = new Redis(env.redisUrl, {
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => {
          if (times > 3) return null;
          return Math.min(times * 100, 3000);
        },
      });
      console.log('Redis connected');
    } else {
      console.log('Redis not configured, using in-memory cache');
      redis = createMockRedis();
    }
  }
  return redis;
}

function createMockRedis() {
  const cache = new Map();
  return {
    ping: () => 'PONG',
    get: (key) => cache.get(key) || null,
    set: (key, value, ...args) => {
      cache.set(key, value);
      return 'OK';
    },
    setex: (key, seconds, value) => {
      cache.set(key, value);
      setTimeout(() => cache.delete(key), seconds * 1000);
      return 'OK';
    },
    del: (key) => cache.delete(key),
    flushall: () => cache.clear(),
    keys: (pattern) => Array.from(cache.keys()).filter(k => k.match(pattern)),
    expire: (key, seconds) => {
      setTimeout(() => cache.delete(key), seconds * 1000);
      return 1;
    },
    quit: () => Promise.resolve()
  };
}

export async function cacheGet(key) {
  try {
    const redis = getRedis();
    const value = await redis.get(key);
    return value ? JSON.parse(value) : null;
  } catch (error) {
    console.error('Cache get error:', error);
    return null;
  }
}

export async function cacheSet(key, value, ttl = 300) {
  try {
    const redis = getRedis();
    await redis.setex(key, ttl, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error('Cache set error:', error);
    return false;
  }
}

export async function cacheDelete(key) {
  try {
    const redis = getRedis();
    await redis.del(key);
    return true;
  } catch (error) {
    console.error('Cache delete error:', error);
    return false;
  }
}

export async function cacheClear() {
  try {
    const redis = getRedis();
    await redis.flushall();
    return true;
  } catch (error) {
    console.error('Cache clear error:', error);
    return false;
  }
}

export function generateCacheKey(prefix, ...parts) {
  return `${prefix}:${parts.join(':')}`;
}
