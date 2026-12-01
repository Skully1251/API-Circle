'use strict';

const { query } = require('../config/db');

const AuditLog = {
  async create({
    actorId,
    actorEmail = null,
    action,
    resourceType,
    resourceId = null,
    targetUserId = null,
    details = {},
    ipAddress = null,
    userAgent = null,
    status = 'success',
  }) {
    const { rows } = await query(
      `INSERT INTO admin.audit_logs
         (actor_id, actor_email, action, resource_type, resource_id, target_user_id, details, ip_address, user_agent, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)
       RETURNING *`,
      [
        actorId,
        actorEmail,
        action,
        resourceType,
        resourceId,
        targetUserId,
        JSON.stringify(details),
        ipAddress,
        userAgent,
        status,
      ]
    );
    return rows[0];
  },

  async findAll({ actorId, targetUserId, action, resourceType, from, to, limit = 50, offset = 0 } = {}) {
    const conditions = [];
    const params = [];

    if (actorId) {
      params.push(actorId);
      conditions.push(`actor_id = $${params.length}`);
    }
    if (targetUserId) {
      params.push(targetUserId);
      conditions.push(`target_user_id = $${params.length}`);
    }
    if (action) {
      params.push(action);
      conditions.push(`action = $${params.length}`);
    }
    if (resourceType) {
      params.push(resourceType);
      conditions.push(`resource_type = $${params.length}`);
    }
    if (from) {
      params.push(from);
      conditions.push(`created_at >= $${params.length}`);
    }
    if (to) {
      params.push(to);
      conditions.push(`created_at <= $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit, offset);

    const { rows } = await query(
      `SELECT * FROM admin.audit_logs
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    return rows;
  },

  async countAll({ actorId, targetUserId, action, resourceType, from, to } = {}) {
    const conditions = [];
    const params = [];

    if (actorId) {
      params.push(actorId);
      conditions.push(`actor_id = $${params.length}`);
    }
    if (targetUserId) {
      params.push(targetUserId);
      conditions.push(`target_user_id = $${params.length}`);
    }
    if (action) {
      params.push(action);
      conditions.push(`action = $${params.length}`);
    }
    if (resourceType) {
      params.push(resourceType);
      conditions.push(`resource_type = $${params.length}`);
    }
    if (from) {
      params.push(from);
      conditions.push(`created_at >= $${params.length}`);
    }
    if (to) {
      params.push(to);
      conditions.push(`created_at <= $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await query(
      `SELECT COUNT(*)::int AS total FROM admin.audit_logs ${whereClause}`,
      params
    );
    return rows[0].total;
  },
};

module.exports = AuditLog;
