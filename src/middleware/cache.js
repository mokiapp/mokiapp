import { cacheGet, cacheSet, cacheDelete, generateCacheKey } from '../config/redis.js';

/**
 * Cache middleware factory
 * Caches GET requests based on request URL and query parameters
 * @param {Object} options - Cache options
 * @param {number} options.ttl - Time to live in seconds (default: 300)
 * @param {string} options.prefix - Cache key prefix (default: 'api')
 * @param {Function} options.keyGenerator - Custom key generator function
 * @returns {Function} Express middleware
 */
export const cacheMiddleware = (options = {}) => {
  const {
    ttl = 300, // 5 minutes default
    prefix = 'api',
    keyGenerator = null
  } = options;

  return async (req, res, next) => {
    // Only cache GET requests
    if (req.method !== 'GET') {
      return next();
    }

    // Skip caching if explicitly disabled
    if (req.query.noCache === 'true') {
      return next();
    }

    // Generate cache key
    const cacheKey = keyGenerator 
      ? keyGenerator(req)
      : generateCacheKey(prefix, req.path, JSON.stringify(req.query));

    try {
      // Try to get from cache
      const cached = await cacheGet(cacheKey);
      
      if (cached) {
        // Return cached response
        res.setHeader('X-Cache', 'HIT');
        return res.json(cached);
      }

      // Cache miss - store original json method
      const originalJson = res.json.bind(res);
      
      // Override json method to cache response
      res.json = function(data) {
        // Cache the response
        cacheSet(cacheKey, data, ttl).catch(err => {
          console.error('Cache set error:', err);
        });
        
        // Send response
        res.setHeader('X-Cache', 'MISS');
        return originalJson(data);
      };

      next();
    } catch (error) {
      console.error('Cache middleware error:', error);
      // Continue without caching on error
      next();
    }
  };
};

/**
 * Invalidate cache middleware
 * Invalidates cache for related resources after state changes
 * @param {Array<string>} patterns - Cache key patterns to invalidate
 * @returns {Function} Express middleware
 */
export const invalidateCache = (patterns = []) => {
  return async (req, res, next) => {
    // Store original end method
    const originalEnd = res.end.bind(res);
    
    // Override end method to invalidate cache after successful response
    res.end = function(...args) {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        // Invalidate cache patterns
        patterns.forEach(pattern => {
          cacheDelete(pattern).catch(err => {
            console.error('Cache invalidation error:', err);
          });
        });
      }
      
      return originalEnd(...args);
    };

    next();
  };
};

/**
 * Cache control middleware
 * Sets HTTP cache headers
 * @param {Object} options - Cache control options
 * @param {number} options.maxAge - Max age in seconds
 * @param {boolean} options.isPrivate - Private cache
 * @param {boolean} options.noStore - No store
 * @returns {Function} Express middleware
 */
export const cacheControl = (options = {}) => {
  const {
    maxAge = 300,
    isPrivate = false,
    noStore = false
  } = options;

  return (req, res, next) => {
    if (noStore) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    } else {
      const directives = [`max-age=${maxAge}`];
      if (isPrivate) directives.push('private');
      else directives.push('public');
      res.setHeader('Cache-Control', directives.join(', '));
    }
    next();
  };
};

/**
 * Cache warming function
 * Pre-loads frequently accessed data into cache
 * @param {Array<Object>} warmupItems - Items to warm up
 * @param {string} warmupItems[].key - Cache key
 * @param {Function} warmupItems[].fetcher - Function to fetch data
 * @param {number} warmupItems[].ttl - Time to live
 */
export async function warmupCache(warmupItems = []) {
  for (const item of warmupItems) {
    try {
      const data = await item.fetcher();
      await cacheSet(item.key, data, item.ttl || 300);
      console.log(`Warmed up cache: ${item.key}`);
    } catch (error) {
      console.error(`Failed to warm up cache: ${item.key}`, error);
    }
  }
}

/**
 * Cache statistics
 * Returns cache hit/miss statistics (if Redis supports it)
 */
export async function getCacheStats() {
  try {
    const redis = require('../config/redis.js').getRedis();
    
    // Check if Redis supports INFO command
    if (redis.info) {
      const info = await redis.info('stats');
      return {
        info: info
      };
    }
    
    return { message: 'Cache stats not available with mock Redis' };
  } catch (error) {
    console.error('Failed to get cache stats:', error);
    return { error: error.message };
  }
}

/**
 * Cache key generators for common patterns
 */
export const cacheKeyGenerators = {
  // User-specific cache key
  user: (req, userId) => generateCacheKey('user', userId),
  
  // Product cache key
  product: (req, productId) => generateCacheKey('product', productId),
  
  // Category cache key
  category: (req, categoryId) => generateCacheKey('category', categoryId),
  
  // Orders cache key
  userOrders: (req, userId) => generateCacheKey('orders', 'user', userId),
  
  // Analytics cache key
  analytics: (req, period) => generateCacheKey('analytics', period),
  
  // Custom cache key based on request
  request: (req) => generateCacheKey('api', req.path, JSON.stringify(req.query))
};

/**
 * Cache invalidation patterns for common resources
 */
export const cacheInvalidationPatterns = {
  // Invalidate all user-related cache
  user: (userId) => [
    generateCacheKey('user', userId),
    generateCacheKey('orders', 'user', userId),
    generateCacheKey('balance', userId)
  ],
  
  // Invalidate all product-related cache
  product: (productId) => [
    generateCacheKey('product', productId),
    generateCacheKey('products', '*')
  ],
  
  // Invalidate all category-related cache
  category: (categoryId) => [
    generateCacheKey('category', categoryId),
    generateCacheKey('categories', '*')
  ],
  
  // Invalidate all analytics cache
  analytics: () => [
    generateCacheKey('analytics', '*')
  ]
};
