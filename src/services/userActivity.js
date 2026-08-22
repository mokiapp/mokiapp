import { db } from '../db/connection.js';

/**
 * Log user activity
 * @param {number} userId - User ID
 * @param {string} action - Action type (login, order, deposit, etc.)
 * @param {Object} details - Additional details
 * @returns {Promise<Object>} Created activity log
 */
export async function logUserActivity(userId, action, details = {}) {
  const [activityId] = await db('user_activity').insert({
    user_id: userId,
    action,
    details: JSON.stringify(details),
    ip_address: details.ip || null,
    user_agent: details.userAgent || null,
    created_at: db.fn.now()
  }).returning('*');

  return db('user_activity').where({ id: activityId }).first();
}

/**
 * Get user activity logs
 * @param {number} userId - User ID
 * @param {number} limit - Limit results
 * @param {number} offset - Offset for pagination
 * @returns {Promise<Array>} Activity logs
 */
export async function getUserActivity(userId, limit = 50, offset = 0) {
  return db('user_activity')
    .where({ user_id: userId })
    .orderBy('created_at', 'desc')
    .limit(limit)
    .offset(offset);
}

/**
 * Get all user activity logs (admin)
 * @param {Object} filters - Filter parameters
 * @param {number} limit - Limit results
 * @param {number} offset - Offset for pagination
 * @returns {Promise<Array>} Activity logs
 */
export async function getAllUserActivity(filters = {}, limit = 100, offset = 0) {
  let query = db('user_activity')
    .join('users', 'user_activity.user_id', 'users.id')
    .select(
      'user_activity.*',
      'users.username',
      'users.telegram_id',
      'users.first_name'
    )
    .orderBy('user_activity.created_at', 'desc')
    .limit(limit)
    .offset(offset);

  if (filters.userId) {
    query = query.where('user_activity.user_id', filters.userId);
  }
  if (filters.action) {
    query = query.where('user_activity.action', filters.action);
  }
  if (filters.startDate) {
    query = query.where('user_activity.created_at', '>=', filters.startDate);
  }
  if (filters.endDate) {
    query = query.where('user_activity.created_at', '<=', filters.endDate);
  }

  return query;
}

/**
 * Get activity statistics
 * @param {number} userId - User ID (optional)
 * @returns {Promise<Object>} Activity statistics
 */
export async function getActivityStats(userId = null) {
  let query = db('user_activity');
  
  if (userId) {
    query = query.where('user_id', userId);
  }

  const totalActivities = await query.count('* as count').first();
  
  const activitiesByAction = await query
    .select('action', db.raw('COUNT(*) as count'))
    .groupBy('action')
    .orderBy('count', 'desc');

  return {
    total: totalActivities.count || 0,
    byAction: activitiesByAction
  };
}

