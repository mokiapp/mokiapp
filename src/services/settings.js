import { db } from '../db/connection.js';

/**
 * Get system setting by key
 * @param {string} key - Setting key
 * @returns {Promise<any>} Setting value
 */
export async function getSetting(key) {
  const setting = await db('system_settings').where({ key }).first();
  if (!setting) return null;
  
  // Parse value based on type
  switch (setting.type) {
    case 'number':
      return Number(setting.value);
    case 'boolean':
      return setting.value === 'true';
    case 'json':
      return JSON.parse(setting.value);
    default:
      return setting.value;
  }
}

/**
 * Get all system settings
 * @returns {Promise<Object>} All settings as key-value pairs
 */
export async function getAllSettings() {
  const settings = await db('system_settings').select('*');
  const result = {};
  
  for (const setting of settings) {
    switch (setting.type) {
      case 'number':
        result[setting.key] = Number(setting.value);
        break;
      case 'boolean':
        result[setting.key] = setting.value === 'true';
        break;
      case 'json':
        result[setting.key] = JSON.parse(setting.value);
        break;
      default:
        result[setting.key] = setting.value;
    }
  }
  
  return result;
}

/**
 * Update or create system setting
 * @param {string} key - Setting key
 * @param {any} value - Setting value
 * @param {string} type - Value type (string, number, boolean, json)
 * @param {string} description - Setting description
 * @param {number} updatedBy - Admin ID who updated the setting
 * @returns {Promise<Object>} Updated setting
 */
export async function updateSetting(key, value, type = 'string', description = null, updatedBy = null) {
  const existing = await db('system_settings').where({ key }).first();
  
  const settingData = {
    key,
    value: String(value),
    type,
    updated_at: db.fn.now()
  };
  
  if (description) {
    settingData.description = description;
  }
  if (updatedBy) {
    settingData.updated_by = updatedBy;
  }
  
  if (existing) {
    await db('system_settings').where({ key }).update(settingData);
  } else {
    await db('system_settings').insert(settingData);
  }
  
  return getSetting(key);
}

/**
 * Delete system setting
 * @param {string} key - Setting key
 * @returns {Promise<void>}
 */
export async function deleteSetting(key) {
  await db('system_settings').where({ key }).del();
}

