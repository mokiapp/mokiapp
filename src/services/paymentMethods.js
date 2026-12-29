import { db } from '../db/connection.js';

/**
 * Get all payment methods
 * @param {boolean} activeOnly - Only return active payment methods
 * @returns {Promise<Array>} Payment methods
 */
export async function getPaymentMethods(activeOnly = true) {
  let query = db('payment_methods').select('*').orderBy('sort_order', 'asc');
  
  if (activeOnly) {
    query = query.where('active', true);
  }
  
  return query;
}

/**
 * Get payment method by ID
 * @param {number} id - Payment method ID
 * @returns {Promise<Object>} Payment method
 */
export async function getPaymentMethod(id) {
  return db('payment_methods').where({ id }).first();
}

/**
 * Create payment method
 * @param {Object} data - Payment method data
 * @param {string} data.name - Payment method name
 * @param {string} data.card_number - Card number
 * @param {string} data.card_holder - Card holder name
 * @param {string} data.bank_name - Bank name
 * @param {string} data.payment_type - Payment type (manual or auto)
 * @param {boolean} data.active - Active status
 * @param {number} data.sort_order - Sort order
 * @param {number} updatedBy - Admin ID who created the payment method
 * @returns {Promise<Object>} Created payment method
 */
export async function createPaymentMethod(data, updatedBy = null) {
  console.log('createPaymentMethod called with data:', data);
  
  // Ensure payment_type is always set with a default value
  const paymentType = data.payment_type || data.paymentType || 'manual';
  
  const insertData = {
    name: data.name,
    card_number: data.card_number || null,
    card_holder: data.card_holder || null,
    bank_name: data.bank_name || null,
    payment_type: paymentType, // Always explicitly set
    active: data.active !== undefined ? data.active : true,
    sort_order: data.sort_order || 0,
    updated_by: updatedBy,
    created_at: db.fn.now(),
    updated_at: db.fn.now()
  };
  
  console.log('Insert data:', insertData);
  console.log('payment_type value:', insertData.payment_type);
  
  const rows = await db('payment_methods').insert(insertData).returning('id');
  const newId = rows[0]?.id ?? rows[0];
  
  console.log('Inserted with ID:', newId);
  
  const result = await getPaymentMethod(newId);
  console.log('Retrieved payment method:', result);
  
  return result;
}

/**
 * Update payment method
 * @param {number} id - Payment method ID
 * @param {Object} data - Payment method data to update
 * @param {number} updatedBy - Admin ID who updated the payment method
 * @returns {Promise<Object>} Updated payment method
 */
export async function updatePaymentMethod(id, data, updatedBy = null) {
  const updateData = {
    updated_at: db.fn.now()
  };
  
  if (data.name !== undefined) updateData.name = data.name;
  if (data.card_number !== undefined) updateData.card_number = data.card_number;
  if (data.card_holder !== undefined) updateData.card_holder = data.card_holder;
  if (data.bank_name !== undefined) updateData.bank_name = data.bank_name;
  if (data.payment_type !== undefined) updateData.payment_type = data.payment_type;
  if (data.active !== undefined) updateData.active = data.active;
  if (data.sort_order !== undefined) updateData.sort_order = data.sort_order;
  if (updatedBy !== null) updateData.updated_by = updatedBy;
  
  await db('payment_methods').where({ id }).update(updateData);
  
  return getPaymentMethod(id);
}

/**
 * Delete payment method
 * @param {number} id - Payment method ID
 * @returns {Promise<void>}
 */
export async function deletePaymentMethod(id) {
  await db('payment_methods').where({ id }).del();
}

/**
 * Toggle payment method active status
 * @param {number} id - Payment method ID
 * @param {boolean} active - Active status
 * @param {number} updatedBy - Admin ID who updated the payment method
 * @returns {Promise<Object>} Updated payment method
 */
export async function togglePaymentMethodActive(id, active, updatedBy = null) {
  await db('payment_methods').where({ id }).update({
    active,
    updated_by: updatedBy,
    updated_at: db.fn.now()
  });
  
  return getPaymentMethod(id);
}

