import { db } from '../db/connection.js';

/**
 * Get all roles
 * @returns {Promise<Array>} Roles
 */
export async function getAllRoles() {
  return db('roles').select('*').orderBy('id');
}

/**
 * Get role by ID
 * @param {number} roleId - Role ID
 * @returns {Promise<Object>} Role
 */
export async function getRoleById(roleId) {
  return db('roles').where({ id: roleId }).first();
}

/**
 * Get role by name
 * @param {string} name - Role name
 * @returns {Promise<Object>} Role
 */
export async function getRoleByName(name) {
  return db('roles').where({ name }).first();
}

/**
 * Create a new role
 * @param {Object} roleData - Role data
 * @returns {Promise<Object>} Created role
 */
export async function createRole(roleData) {
  const [role] = await db('roles')
    .insert({
      name: roleData.name,
      display_name: roleData.display_name,
      description: roleData.description,
      permissions: JSON.stringify(roleData.permissions || [])
    })
    .returning('*');
  return role;
}

/**
 * Update a role
 * @param {number} roleId - Role ID
 * @param {Object} roleData - Role data
 * @returns {Promise<Object>} Updated role
 */
export async function updateRole(roleId, roleData) {
  const [role] = await db('roles')
    .where({ id: roleId })
    .update({
      display_name: roleData.display_name,
      description: roleData.description,
      permissions: JSON.stringify(roleData.permissions || []),
      updated_at: db.fn.now()
    })
    .returning('*');
  return role;
}

/**
 * Delete a role
 * @param {number} roleId - Role ID
 * @returns {Promise<void>}
 */
export async function deleteRole(roleId) {
  await db('roles').where({ id: roleId }).del();
}

/**
 * Assign role to admin
 * @param {number} adminId - Admin ID
 * @param {number} roleId - Role ID
 * @returns {Promise<Object>} Admin role assignment
 */
export async function assignRoleToAdmin(adminId, roleId) {
  const [assignment] = await db('admin_roles')
    .insert({
      admin_id: adminId,
      role_id: roleId
    })
    .returning('*');
  return assignment;
}

/**
 * Remove role from admin
 * @param {number} adminId - Admin ID
 * @param {number} roleId - Role ID
 * @returns {Promise<void>}
 */
export async function removeRoleFromAdmin(adminId, roleId) {
  await db('admin_roles')
    .where({ admin_id: adminId, role_id: roleId })
    .del();
}

/**
 * Get admin roles
 * @param {number} adminId - Admin ID
 * @returns {Promise<Array>} Admin roles
 */
export async function getAdminRoles(adminId) {
  return db('admin_roles')
    .join('roles', 'admin_roles.role_id', 'roles.id')
    .select('roles.*', 'admin_roles.created_at as assigned_at')
    .where('admin_roles.admin_id', adminId);
}

/**
 * Check if admin has permission
 * @param {number} adminId - Admin ID
 * @param {string} permission - Permission to check
 * @returns {Promise<boolean>} Has permission
 */
export async function hasPermission(adminId, permission) {
  const roles = await getAdminRoles(adminId);
  
  for (const role of roles) {
    const permissions = JSON.parse(role.permissions || '[]');
    
    // Super admin has all permissions
    if (permissions.includes('*')) {
      return true;
    }
    
    // Check for exact permission match
    if (permissions.includes(permission)) {
      return true;
    }
    
    // Check for wildcard permissions (e.g., 'users.*' matches 'users.view')
    for (const perm of permissions) {
      if (perm.endsWith('*')) {
        const prefix = perm.slice(0, -1);
        if (permission.startsWith(prefix)) {
          return true;
        }
      }
    }
  }
  
  return false;
}

/**
 * Get all permissions for an admin
 * @param {number} adminId - Admin ID
 * @returns {Promise<Array>} Permissions
 */
export async function getAdminPermissions(adminId) {
  const roles = await getAdminRoles(adminId);
  const permissions = new Set();
  
  for (const role of roles) {
    const rolePermissions = JSON.parse(role.permissions || '[]');
    
    if (rolePermissions.includes('*')) {
      return ['*']; // Super admin has all permissions
    }
    
    rolePermissions.forEach(perm => permissions.add(perm));
  }
  
  return Array.from(permissions);
}

