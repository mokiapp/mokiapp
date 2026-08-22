import { db } from '../db/connection.js';

/**
 * Convert data to CSV format
 * @param {Array} data - Data to convert
 * @param {Array} headers - CSV headers
 * @returns {string} CSV string
 */
function arrayToCSV(data, headers) {
  if (!data || data.length === 0) {
    return headers.join(',') + '\n';
  }
  
  const csvRows = [];
  csvRows.push(headers.join(','));
  
  for (const row of data) {
    const values = headers.map(header => {
      const value = row[header];
      // Handle null/undefined
      if (value === null || value === undefined) return '';
      // Handle objects/arrays
      if (typeof value === 'object') return JSON.stringify(value);
      // Escape quotes and wrap in quotes if contains comma
      const stringValue = String(value);
      if (stringValue.includes(',') || stringValue.includes('"') || stringValue.includes('\n')) {
        return `"${stringValue.replace(/"/g, '""')}"`;
      }
      return stringValue;
    });
    csvRows.push(values.join(','));
  }
  
  return csvRows.join('\n');
}

/**
 * Export orders to CSV
 * @param {Object} filters - Filter parameters
 * @param {string} filters.status - Filter by status
 * @param {string} filters.startDate - Start date
 * @param {string} filters.endDate - End date
 * @returns {Promise<string>} CSV string
 */
export async function exportOrdersToCSV(filters = {}) {
  let query = db('orders')
    .select(
      'orders.id',
      'orders.public_id',
      'orders.user_id',
      'users.username',
      'users.telegram_id',
      'orders.product_id',
      'products.name as product_name',
      'orders.amount',
      'orders.currency',
      'orders.status',
      'orders.target_user_id',
      'orders.target_server_id',
      'orders.created_at',
      'orders.updated_at'
    )
    .leftJoin('users', 'orders.user_id', 'users.id')
    .leftJoin('products', 'orders.product_id', 'products.id')
    .orderBy('orders.created_at', 'desc');
  
  if (filters.status) {
    query = query.where('orders.status', filters.status);
  }
  if (filters.startDate) {
    query = query.where('orders.created_at', '>=', filters.startDate);
  }
  if (filters.endDate) {
    query = query.where('orders.created_at', '<=', filters.endDate);
  }
  
  const orders = await query;
  
  const headers = [
    'id', 'public_id', 'user_id', 'username', 'telegram_id',
    'product_id', 'product_name', 'amount', 'currency', 'status',
    'target_user_id', 'target_server_id', 'created_at', 'updated_at'
  ];
  
  return arrayToCSV(orders, headers);
}

/**
 * Export users to CSV
 * @param {Object} filters - Filter parameters
 * @param {boolean} filters.bannedOnly - Only banned users
 * @returns {Promise<string>} CSV string
 */
export async function exportUsersToCSV(filters = {}) {
  let query = db('users')
    .select(
      'id',
      'telegram_id',
      'username',
      'first_name',
      'balance',
      'referral_code',
      'referred_by',
      'created_at',
      'updated_at'
    )
    .orderBy('created_at', 'desc');
  
  if (filters.bannedOnly) {
    // Assuming we add a banned column to users table
    // query = query.where('banned', true);
  }
  
  const users = await query;
  
  const headers = [
    'id', 'telegram_id', 'username', 'first_name', 'balance',
    'referral_code', 'referred_by', 'created_at', 'updated_at'
  ];
  
  return arrayToCSV(users, headers);
}

/**
 * Export transactions to CSV
 * @param {Object} filters - Filter parameters
 * @param {string} filters.type - Filter by type
 * @param {string} filters.status - Filter by status
 * @param {string} filters.startDate - Start date
 * @param {string} filters.endDate - End date
 * @returns {Promise<string>} CSV string
 */
export async function exportTransactionsToCSV(filters = {}) {
  let query = db('transactions')
    .select(
      'transactions.id',
      'transactions.user_id',
      'users.username',
      'users.telegram_id',
      'transactions.type',
      'transactions.amount',
      'transactions.currency',
      'transactions.status',
      'transactions.provider',
      'transactions.reference',
      'transactions.created_at',
      'transactions.updated_at'
    )
    .leftJoin('users', 'transactions.user_id', 'users.id')
    .orderBy('transactions.created_at', 'desc');
  
  if (filters.type) {
    query = query.where('transactions.type', filters.type);
  }
  if (filters.status) {
    query = query.where('transactions.status', filters.status);
  }
  if (filters.startDate) {
    query = query.where('transactions.created_at', '>=', filters.startDate);
  }
  if (filters.endDate) {
    query = query.where('transactions.created_at', '<=', filters.endDate);
  }
  
  const transactions = await query;
  
  const headers = [
    'id', 'user_id', 'username', 'telegram_id', 'type',
    'amount', 'currency', 'status', 'provider', 'reference',
    'created_at', 'updated_at'
  ];
  
  return arrayToCSV(transactions, headers);
}

/**
 * Export admin logs to CSV
 * @param {Object} filters - Filter parameters
 * @param {number} filters.adminId - Filter by admin ID
 * @param {string} filters.action - Filter by action
 * @param {string} filters.startDate - Start date
 * @param {string} filters.endDate - End date
 * @returns {Promise<string>} CSV string
 */
export async function exportAdminLogsToCSV(filters = {}) {
  let query = db('admin_logs')
    .select(
      'admin_logs.id',
      'admin_logs.admin_id',
      'admins.telegram_id as admin_telegram_id',
      'admin_logs.action',
      'admin_logs.entity_type',
      'admin_logs.entity_id',
      'admin_logs.details',
      'admin_logs.ip_address',
      'admin_logs.created_at'
    )
    .leftJoin('admins', 'admin_logs.admin_id', 'admins.id')
    .orderBy('admin_logs.created_at', 'desc');
  
  if (filters.adminId) {
    query = query.where('admin_logs.admin_id', filters.adminId);
  }
  if (filters.action) {
    query = query.where('admin_logs.action', filters.action);
  }
  if (filters.startDate) {
    query = query.where('admin_logs.created_at', '>=', filters.startDate);
  }
  if (filters.endDate) {
    query = query.where('admin_logs.created_at', '<=', filters.endDate);
  }
  
  const logs = await query;
  
  const headers = [
    'id', 'admin_id', 'admin_telegram_id', 'action',
    'entity_type', 'entity_id', 'details', 'ip_address', 'created_at'
  ];
  
  return arrayToCSV(logs, headers);
}
