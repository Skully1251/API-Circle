'use strict';

const { getClient } = require('../config/db');
const { redis, KEYS } = require('../config/redis');
const User = require('../models/User');
const Role = require('../models/Role');
const RefreshToken = require('../models/RefreshToken');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

const MANAGEABLE_ROLES = new Set(['consumer', 'provider']);

function assertManageableRole(roleName) {
  if (typeof roleName !== 'string' || !MANAGEABLE_ROLES.has(roleName)) {
    throw new AppError(
      'Invalid role. Only consumer and provider roles can be assigned or removed',
      400,
      'INVALID_ROLE'
    );
  }
}

async function invalidateUserRolesCache(userId) {
  try {
    await redis.del(KEYS.userRoles(userId));
  } catch (err) {
    logger.warn('Failed to invalidate user roles cache', { userId, errMessage: err.message });
  }
}

const adminUserService = {
  /**
   * List users with pagination and filters.
   */
  async listUsers({ search, role, isActive, page = 1, limit = 20 } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const safePage = Math.max(Number(page) || 1, 1);
    const offset = (safePage - 1) * safeLimit;

    const [users, total] = await Promise.all([
      User.findAll({ search, role, isActive, limit: safeLimit, offset }),
      User.countAll({ search, role, isActive }),
    ]);

    return {
      users: users.map((u) => ({
        id: u.id,
        email: u.email,
        isEmailVerified: u.is_email_verified,
        isActive: u.is_active,
        lastLoginAt: u.last_login_at,
        createdAt: u.created_at,
        updatedAt: u.updated_at,
        roles: u.roles || [],
      })),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.ceil(total / safeLimit),
      },
    };
  },

  /**
   * Get a single user with their assigned roles.
   */
  async getUserWithRoles(userId) {
    const user = await User.findById(userId);
    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }

    const roles = await Role.findByUserId(userId);
    return {
      id: user.id,
      email: user.email,
      isEmailVerified: user.is_email_verified,
      isActive: user.is_active,
      lastLoginAt: user.last_login_at,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
      roles: roles.map((r) => r.name),
    };
  },

  /**
   * Add a role ('consumer' or 'provider') to a user if they do not already have it.
   */
  async addRoleToUser({ userId, roleName, assignedBy = null }) {
    assertManageableRole(roleName);

    const client = await getClient();
    let userEmail;
    let updatedRoles;
    try {
      await client.query('BEGIN');

      const userRes = await client.query(
        `SELECT id, email FROM auth.users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [userId]
      );
      if (userRes.rows.length === 0) {
        throw new AppError('User not found', 404, 'USER_NOT_FOUND');
      }
      userEmail = userRes.rows[0].email;

      const roleRes = await client.query(
        `SELECT id, name FROM auth.roles WHERE name = $1`,
        [roleName]
      );
      if (roleRes.rows.length === 0) {
        throw new AppError(`Role '${roleName}' is not configured in database`, 500, 'ROLE_NOT_FOUND');
      }
      const targetRole = roleRes.rows[0];

      const existingRolesRes = await client.query(
        `SELECT r.id, r.name
         FROM auth.roles r
         JOIN auth.user_roles ur ON ur.role_id = r.id
         WHERE ur.user_id = $1`,
        [userId]
      );
      const currentRoleNames = existingRolesRes.rows.map((r) => r.name);

      if (currentRoleNames.includes(roleName)) {
        throw new AppError(`User already has the '${roleName}' role`, 409, 'ROLE_ALREADY_ASSIGNED');
      }

      await client.query(
        `INSERT INTO auth.user_roles (user_id, role_id, assigned_by)
         VALUES ($1, $2, $3)`,
        [userId, targetRole.id, assignedBy]
      );

      updatedRoles = [...currentRoleNames, roleName].sort();
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      if (err.code === '23505') {
        throw new AppError(`User already has the '${roleName}' role`, 409, 'ROLE_ALREADY_ASSIGNED');
      }
      throw err;
    } finally {
      client.release();
    }

    await invalidateUserRolesCache(userId);
    logger.info('Role added to user', { userId, role: roleName, assignedBy });

    return {
      userId,
      email: userEmail,
      roles: updatedRoles,
    };
  },

  /**
   * Remove a role ('consumer' or 'provider') from a user unless it is their only role.
   */
  async removeRoleFromUser({ userId, roleName }) {
    assertManageableRole(roleName);

    const client = await getClient();
    let userEmail;
    let remainingRoles;
    try {
      await client.query('BEGIN');

      const userRes = await client.query(
        `SELECT id, email FROM auth.users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [userId]
      );
      if (userRes.rows.length === 0) {
        throw new AppError('User not found', 404, 'USER_NOT_FOUND');
      }
      userEmail = userRes.rows[0].email;

      const existingRolesRes = await client.query(
        `SELECT r.id, r.name
         FROM auth.roles r
         JOIN auth.user_roles ur ON ur.role_id = r.id
         WHERE ur.user_id = $1`,
        [userId]
      );
      const currentRoles = existingRolesRes.rows;
      const targetRole = currentRoles.find((r) => r.name === roleName);

      if (!targetRole) {
        throw new AppError(`User does not have the '${roleName}' role`, 404, 'ROLE_NOT_ASSIGNED');
      }

      if (currentRoles.length <= 1) {
        throw new AppError(
          'Cannot remove the only remaining role from a user',
          400,
          'CANNOT_REMOVE_LAST_ROLE'
        );
      }

      await client.query(
        `DELETE FROM auth.user_roles WHERE user_id = $1 AND role_id = $2`,
        [userId, targetRole.id]
      );

      remainingRoles = currentRoles
        .filter((r) => r.name !== roleName)
        .map((r) => r.name)
        .sort();

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await invalidateUserRolesCache(userId);
    logger.info('Role removed from user', { userId, role: roleName });

    return {
      userId,
      email: userEmail,
      roles: remainingRoles,
    };
  },

  /**
   * Activate or suspend a user account.
   */
  async updateUserStatus({ userId, isActive }) {
    if (typeof isActive !== 'boolean') {
      throw new AppError('isActive must be a boolean', 400, 'VALIDATION_ERROR');
    }

    const updated = await User.updateActiveStatus(userId, isActive);
    if (!updated) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }

    if (!isActive) {
      await RefreshToken.revokeAllForUser(userId, 'admin_suspended');
    }

    const roles = await Role.findByUserId(userId);
    logger.info('User active status updated', { userId, isActive });

    return {
      id: updated.id,
      email: updated.email,
      isEmailVerified: updated.is_email_verified,
      isActive: updated.is_active,
      lastLoginAt: updated.last_login_at,
      createdAt: updated.created_at,
      updatedAt: updated.updated_at,
      roles: roles.map((r) => r.name),
    };
  },
};

module.exports = adminUserService;
