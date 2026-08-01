import { db } from '../db/connection.js';

/**
 * Ban user
 * @param {number} userId - User ID
 * @param {string} reason - Ban reason
 * @param {number} adminId - Admin ID who banned the user
 * @returns {Promise<Object>} Updated user
 */
export async function banUser(userId, reason = null, adminId = null) {
  await db('users').where({ id: userId }).update({
    banned: true,
    ban_reason: reason,
    updated_at: db.fn.now()
  });
  
  return db('users').where({ id: userId }).first();
}

/**
 * Unban user
 * @param {number} userId - User ID
 * @param {number} adminId - Admin ID who unbanned the user
 * @returns {Promise<Object>} Updated user
 */
export async function unbanUser(userId, adminId = null) {
  await db('users').where({ id: userId }).update({
    banned: false,
    ban_reason: null,
    updated_at: db.fn.now()
  });
  
  return db('users').where({ id: userId }).first();
}

/**
 * Update user balance
 * @param {number} userId - User ID
 * @param {number} amount - New balance amount
 * @param {string} reason - Reason for balance change
 * @param {number} adminId - Admin ID who updated the balance
 * @returns {Promise<Object>} Updated user
 */
export async function updateUserBalance(userId, amount, reason = null, adminId = null) {
  await db('users').where({ id: userId }).increment('balance', amount).update({
    updated_at: db.fn.now()
  });
  
  return db('users').where({ id: userId }).first();
}

/**
 * Get user by ID
 * @param {number} userId - User ID
 * @returns {Promise<Object>} User
 */
export async function getUserById(userId) {
  return db('users').where({ id: userId }).first();
}

/**
 * Get user by Telegram ID
 * @param {string} telegramId - Telegram ID
 * @returns {Promise<Object>} User
 */
export async function getUserByTelegramId(telegramId) {
  return db('users').where({ telegram_id: String(telegramId) }).first();
}

/**
 * Get user by username
 * @param {string} username - Username
 * @returns {Promise<Object>} User
 */
export async function getUserByUsername(username) {
  return db('users').where({ username }).first();
}

/**
 * Get all users with filters
 * @param {Object} filters - Filter parameters
 * @param {boolean} filters.bannedOnly - Only banned users
 * @param {boolean} filters.activeOnly - Only active users
 * @param {number} filters.limit - Limit results
 * @param {number} filters.offset - Offset for pagination
 * @returns {Promise<Array>} Users
 */
export async function getUsers({ bannedOnly, activeOnly, limit = 100, offset = 0 } = {}) {
  let query = db('users')
    .select('*')
    .orderBy('created_at', 'desc')
    .limit(limit)
    .offset(offset);
  
  if (bannedOnly) {
    query = query.where('banned', true);
  }
  if (activeOnly) {
    query = query.where('banned', false);
  }
  
  return query;
}

/**
 * Search users by username or Telegram ID with filters
 * @param {string} query - Search query
 * @param {Object} filters - Additional filters
 * @param {number} limit - Limit results
 * @returns {Promise<Array>} Users
 */
export async function searchUsers(query, filters = {}, limit = 20) {
  let queryBuilder = db('users').select('*');

  // Text search
  if (query) {
    queryBuilder = queryBuilder.where(function() {
      this.where('username', 'like', `%${query}%`)
        .orWhere('telegram_id', 'like', `%${query}%`)
        .orWhere('first_name', 'like', `%${query}%`)
        .orWhere('last_name', 'like', `%${query}%`);
    });
  }

  // Status filter
  if (filters.status === 'active') {
    queryBuilder = queryBuilder.where('banned', false);
  } else if (filters.status === 'banned') {
    queryBuilder = queryBuilder.where('banned', true);
  }

  // Balance filters
  if (filters.minBalance !== undefined) {
    queryBuilder = queryBuilder.where('balance', '>=', Number(filters.minBalance));
  }
  if (filters.maxBalance !== undefined) {
    queryBuilder = queryBuilder.where('balance', '<=', Number(filters.maxBalance));
  }

  // Date filters
  if (filters.startDate) {
    queryBuilder = queryBuilder.where('created_at', '>=', filters.startDate);
  }
  if (filters.endDate) {
    queryBuilder = queryBuilder.where('created_at', '<=', filters.endDate);
  }

  return queryBuilder
    .orderBy('created_at', 'desc')
    .limit(limit);
}
