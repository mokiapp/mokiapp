import crypto from 'crypto';
import { db } from '../db/connection.js';

/**
 * Generate a secure API key
 * @param {string} prefix - Key prefix (e.g., 'byzen_')
 * @returns {string} Generated API key
 */
export function generateApiKey(prefix = 'byzen_') {
  const randomBytes = crypto.randomBytes(32).toString('hex');
  return `${prefix}${randomBytes}`;
}

/**
 * Hash API key for storage
 * @param {string} apiKey - API key to hash
 * @returns {string} Hashed API key
 */
export function hashApiKey(apiKey) {
  return crypto.createHash('sha256').update(apiKey).digest('hex');
}

/**
 * Verify API key against hash
 * @param {string} apiKey - API key to verify
 * @param {string} hashedKey - Hashed key to compare against
 * @returns {boolean} Valid or not
 */
export function verifyApiKey(apiKey, hashedKey) {
  const hashed = hashApiKey(apiKey);
  return crypto.timingSafeEqual(
    Buffer.from(hashed, 'hex'),
    Buffer.from(hashedKey, 'hex')
  );
}

/**
 * Create a new API key
 * @param {Object} keyData - Key data
 * @param {string} keyData.name - Key name/description
 * @param {number} keyData.userId - User ID (optional)
 * @param {Array<string>} keyData.scopes - Key scopes/permissions
 * @param {number} keyData.expiresIn - Expiration time in seconds (optional)
 * @returns {Promise<Object>} Created API key
 */
export async function createApiKey(keyData) {
  const apiKey = generateApiKey();
  const hashedKey = hashApiKey(apiKey);
  
  const expiresAt = keyData.expiresIn 
    ? new Date(Date.now() + keyData.expiresIn * 1000)
    : null;
  
  const [key] = await db('api_keys')
    .insert({
      name: keyData.name,
      user_id: keyData.userId || null,
      hashed_key: hashedKey,
      scopes: JSON.stringify(keyData.scopes || []),
      expires_at: expiresAt,
      last_used_at: null,
      is_active: true
    })
    .returning('*');
  
  // Return the plain key only on creation
  return {
    ...key,
    plain_key: apiKey // Only returned once
  };
}

/**
 * Get API key by ID
 * @param {number} keyId - Key ID
 * @returns {Promise<Object>} API key
 */
export async function getApiKeyById(keyId) {
  const key = await db('api_keys').where({ id: keyId }).first();
  if (key) {
    delete key.hashed_key; // Never return hashed key
  }
  return key;
}

/**
 * Get API keys for a user
 * @param {number} userId - User ID
 * @returns {Promise<Array>} API keys
 */
export async function getApiKeysByUser(userId) {
  const keys = await db('api_keys')
    .where({ user_id: userId })
    .select('*')
    .orderBy('created_at', 'desc');
  
  return keys.map(key => {
    delete key.hashed_key;
    return key;
  });
}

/**
 * Validate API key
 * @param {string} apiKey - API key to validate
 * @returns {Promise<Object|null>} Validated key or null
 */
export async function validateApiKey(apiKey) {
  const hashedKey = hashApiKey(apiKey);
  
  const key = await db('api_keys')
    .where({ hashed_key: hashedKey, is_active: true })
    .first();
  
  if (!key) return null;
  
  // Check expiration
  if (key.expires_at && new Date(key.expires_at) < new Date()) {
    return null;
  }
  
  // Update last used timestamp
  await db('api_keys')
    .where({ id: key.id })
    .update({ last_used_at: db.fn.now() });
  
  delete key.hashed_key;
  return key;
}

/**
 * Revoke (deactivate) API key
 * @param {number} keyId - Key ID
 * @returns {Promise<void>}
 */
export async function revokeApiKey(keyId) {
  await db('api_keys')
    .where({ id: keyId })
    .update({ is_active: false });
}

/**
 * Delete API key
 * @param {number} keyId - Key ID
 * @returns {Promise<void>}
 */
export async function deleteApiKey(keyId) {
  await db('api_keys').where({ id: keyId }).del();
}

/**
 * Rotate API key (create new, revoke old)
 * @param {number} keyId - Key ID to rotate
 * @returns {Promise<Object>} New API key
 */
export async function rotateApiKey(keyId) {
  const oldKey = await db('api_keys').where({ id: keyId }).first();
  
  if (!oldKey) {
    throw new Error('API key not found');
  }
  
  // Create new key with same properties
  const newKey = await createApiKey({
    name: oldKey.name,
    userId: oldKey.user_id,
    scopes: JSON.parse(oldKey.scopes || '[]'),
    expiresIn: oldKey.expires_at 
      ? Math.floor((new Date(oldKey.expires_at) - Date.now()) / 1000)
      : null
  });
  
  // Revoke old key
  await revokeApiKey(keyId);
  
  return newKey;
}

/**
 * Check if API key has required scope
 * @param {Object} key - API key object
 * @param {string} scope - Required scope
 * @returns {boolean} Has scope or not
 */
export function hasScope(key, scope) {
  const scopes = JSON.parse(key.scopes || '[]');
  
  // Wildcard scope
  if (scopes.includes('*')) return true;
  
  // Exact match
  if (scopes.includes(scope)) return true;
  
  // Wildcard prefix match (e.g., 'users:*' matches 'users:read')
  for (const s of scopes) {
    if (s.endsWith('*')) {
      const prefix = s.slice(0, -1);
      if (scope.startsWith(prefix)) return true;
    }
  }
  
  return false;
}

/**
 * Clean up expired API keys
 * @returns {Promise<number>} Number of keys cleaned up
 */
export async function cleanupExpiredKeys() {
  const result = await db('api_keys')
    .where('expires_at', '<', db.fn.now())
    .del();
  
  return result;
}

/**
 * Get API key usage statistics
 * @param {number} keyId - Key ID
 * @returns {Promise<Object>} Usage statistics
 */
export async function getApiKeyStats(keyId) {
  const key = await db('api_keys').where({ id: keyId }).first();
  
  if (!key) {
    throw new Error('API key not found');
  }
  
  // Calculate days since creation
  const daysSinceCreation = Math.floor(
    (Date.now() - new Date(key.created_at).getTime()) / (1000 * 60 * 60 * 24)
  ) || 1;
  
  return {
    id: key.id,
    name: key.name,
    created_at: key.created_at,
    last_used_at: key.last_used_at,
    expires_at: key.expires_at,
    is_active: key.is_active,
    days_since_creation: daysSinceCreation,
    scopes: JSON.parse(key.scopes || '[]')
  };
}

