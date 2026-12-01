'use strict';

const { query, getClient } = require('../config/db');

const User = {
  /**
   * Create a new user record.
   */
  async create({ email, passwordHash }) {
    const { rows } = await query(
      `INSERT INTO auth.users (email, password_hash)
       VALUES ($1, $2)
       RETURNING id, email, is_email_verified, is_active, created_at`,
      [email, passwordHash]
    );
    return rows[0];
  },

  /**
   * Find a user by email (excludes soft-deleted).
   */
  async findByEmail(email) {
    const { rows } = await query(
      `SELECT id, email, password_hash, is_email_verified, is_active,
              failed_login_attempts, locked_until, last_login_at, created_at, updated_at
       FROM auth.users
       WHERE email = $1 AND deleted_at IS NULL`,
      [email]
    );
    return rows[0] || null;
  },

  /**
   * Find a user by id (excludes soft-deleted).
   */
  async findById(id) {
    const { rows } = await query(
      `SELECT id, email, is_email_verified, is_active,
              last_login_at, created_at, updated_at
       FROM auth.users
       WHERE id = $1 AND deleted_at IS NULL`,
      [id]
    );
    return rows[0] || null;
  },

  /**
   * Update the last login timestamp and IP, reset failed attempts.
   */
  async recordLogin(id, ip) {
    await query(
      `UPDATE auth.users
       SET last_login_at = NOW(),
           last_login_ip = $2,
           failed_login_attempts = 0,
           locked_until = NULL,
           updated_at = NOW()
       WHERE id = $1`,
      [id, ip]
    );
  },

  /**
   * Increment failed login attempts and optionally lock the account.
   */
  async recordFailedLogin(id, lockUntil = null) {
    await query(
      `UPDATE auth.users
       SET failed_login_attempts = failed_login_attempts + 1,
           locked_until = COALESCE($2, locked_until),
           updated_at = NOW()
       WHERE id = $1`,
      [id, lockUntil]
    );
  },

  /**
   * Mark email as verified.
   */
  async verifyEmail(id) {
    await query(
      `UPDATE auth.users
       SET is_email_verified = true,
           email_verified_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [id]
    );
  },

  /**
   * Update password hash.
   */
  async updatePassword(id, passwordHash) {
    await query(
      `UPDATE auth.users
       SET password_hash = $2,
           updated_at = NOW()
       WHERE id = $1`,
      [id, passwordHash]
    );
  },

  /**
   * Soft-delete a user.
   */
  async softDelete(id) {
    await query(
      `UPDATE auth.users SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [id]
    );
  },

  /**
   * List users with optional search, role, and active filters.
   */
  async findAll({ search, role, isActive, limit = 50, offset = 0 } = {}) {
    const conditions = ['u.deleted_at IS NULL'];
    const params = [];

    if (search) {
      params.push(`%${search.toLowerCase()}%`);
      conditions.push(`LOWER(u.email) LIKE $${params.length}`);
    }

    if (typeof isActive === 'boolean') {
      params.push(isActive);
      conditions.push(`u.is_active = $${params.length}`);
    }

    if (role) {
      params.push(role);
      conditions.push(
        `EXISTS (
          SELECT 1 FROM auth.user_roles ur2
          JOIN auth.roles r2 ON r2.id = ur2.role_id
          WHERE ur2.user_id = u.id AND r2.name = $${params.length}
        )`
      );
    }

    const whereClause = conditions.join(' AND ');
    params.push(limit, offset);

    const { rows } = await query(
      `SELECT u.id, u.email, u.is_email_verified, u.is_active,
              u.last_login_at, u.created_at, u.updated_at,
              COALESCE(
                ARRAY_AGG(r.name ORDER BY r.name) FILTER (WHERE r.name IS NOT NULL),
                '{}'
              ) AS roles
       FROM auth.users u
       LEFT JOIN auth.user_roles ur ON ur.user_id = u.id
       LEFT JOIN auth.roles r ON r.id = ur.role_id
       WHERE ${whereClause}
       GROUP BY u.id
       ORDER BY u.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    return rows;
  },

  /**
   * Count users matching filters.
   */
  async countAll({ search, role, isActive } = {}) {
    const conditions = ['u.deleted_at IS NULL'];
    const params = [];

    if (search) {
      params.push(`%${search.toLowerCase()}%`);
      conditions.push(`LOWER(u.email) LIKE $${params.length}`);
    }

    if (typeof isActive === 'boolean') {
      params.push(isActive);
      conditions.push(`u.is_active = $${params.length}`);
    }

    if (role) {
      params.push(role);
      conditions.push(
        `EXISTS (
          SELECT 1 FROM auth.user_roles ur2
          JOIN auth.roles r2 ON r2.id = ur2.role_id
          WHERE ur2.user_id = u.id AND r2.name = $${params.length}
        )`
      );
    }

    const { rows } = await query(
      `SELECT COUNT(*)::int AS total FROM auth.users u WHERE ${conditions.join(' AND ')}`,
      params
    );
    return rows[0].total;
  },

  /**
   * Update a user's active status.
   */
  async updateActiveStatus(id, isActive) {
    const { rows } = await query(
      `UPDATE auth.users
       SET is_active = $2, updated_at = NOW()
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING id, email, is_email_verified, is_active, last_login_at, created_at, updated_at`,
      [id, isActive]
    );
    return rows[0] || null;
  },
};

module.exports = User;
