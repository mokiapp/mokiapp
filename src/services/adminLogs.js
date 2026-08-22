import { db } from '../db/connection.js';

/**
 * Log admin action
 * @param {Object} params - Log parameters
 * @param {number} params.adminId - Admin ID
 * @param {string} params.action - Action type (create, update, delete, approve, reject, etc.)
 * @param {string} params.entityType - Entity type (user, order, deposit, product, etc.)
 * @param {number} params.entityId - Entity ID
 * @param {Object} params.details - Additional details as object
 * @param {string} params.ipAddress - IP address
 * @param {string} params.userAgent - User agent
 * @returns {Promise<void>}
 */
export async function logAdminAction({ adminId, action, entityType, entityId, details, ipAddress, userAgent }) {
  try {
    await db('admin_logs').insert({
      admin_id: adminId,
      action,
      entity_type: entityType,
      entity_id: entityId || null,
      details: details ? JSON.stringify(details) : null,
      ip_address: ipAddress || null,
      user_agent: userAgent || null,
      created_at: db.fn.now()
    }).returning('*');
  } catch (error) {
    console.error('Failed to log admin action:', error);
    // Don't throw error to avoid breaking main functionality
  }
}

/**
 * Get admin logs with filtering
 * @param {Object} filters - Filter parameters
 * @param {number} filters.adminId - Filter by admin ID
 * @param {string} filters.action - Filter by action
 * @param {string} filters.entityType - Filter by entity type
 * @param {number} filters.limit - Limit results
 * @param {number} filters.offset - Offset for pagination
 * @returns {Promise<Array>} Admin logs
 */
export async function getAdminLogs({ adminId, action, entityType, limit = 100, offset = 0 } = {}) {
  let query = db('admin_logs')
    .select(
      'admin_logs.*',
      'admins.telegram_id as admin_telegram_id'
    )
    .leftJoin('admins', 'admin_logs.admin_id', 'admins.id')
    .orderBy('admin_logs.created_at', 'desc')
    .limit(limit)
    .offset(offset);

  if (adminId) {
    query = query.where('admin_logs.admin_id', adminId);
  }
  if (action) {
    query = query.where('admin_logs.action', action);
  }
  if (entityType) {
    query = query.where('admin_logs.entity_type', entityType);
  }

  const logs = await query;
  
  // Parse details JSON
  return logs.map(log => ({
    ...log,
    details: log.details ? JSON.parse(log.details) : null
  }));
}

/**
 * Get admin activity statistics
 * @param {number} adminId - Admin ID (optional)
 * @returns {Promise<Object>} Activity statistics
 */
export async function getAdminStats(adminId = null) {
  let query = db('admin_logs');
  
  if (adminId) {
    query = query.where('admin_id', adminId);
  }

  const logs = await query.select('*');
  
  const stats = {
    total: logs.length,
    byAction: {},
    byEntityType: {},
    recent: logs.slice(0, 10).map(log => ({
      ...log,
      details: log.details ? JSON.parse(log.details) : null
    }))
  };

  logs.forEach(log => {
    stats.byAction[log.action] = (stats.byAction[log.action] || 0) + 1;
    stats.byEntityType[log.entity_type] = (stats.byEntityType[log.entity_type] || 0) + 1;
  });

  return stats;
}

