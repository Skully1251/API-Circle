'use strict';

const { query } = require('../config/db');

const SecurityAlert = {
  async create({
    alertType,
    severity = 'medium',
    title,
    description = null,
    targetUserId = null,
    sourceService = null,
    details = {},
  }) {
    const { rows } = await query(
      `INSERT INTO admin.security_alerts
         (alert_type, severity, title, description, target_user_id, source_service, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
       RETURNING *`,
      [alertType, severity, title, description, targetUserId, sourceService, JSON.stringify(details)]
    );
    return rows[0];
  },

  async findById(id) {
    const { rows } = await query(
      'SELECT * FROM admin.security_alerts WHERE id = $1',
      [id]
    );
    return rows[0] || null;
  },

  async findAll({ severity, status, targetUserId, limit = 50, offset = 0 } = {}) {
    const conditions = [];
    const params = [];

    if (severity) {
      params.push(severity);
      conditions.push(`severity = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }
    if (targetUserId) {
      params.push(targetUserId);
      conditions.push(`target_user_id = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit, offset);

    const { rows } = await query(
      `SELECT * FROM admin.security_alerts
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    return rows;
  },

  async countAll({ severity, status, targetUserId } = {}) {
    const conditions = [];
    const params = [];

    if (severity) {
      params.push(severity);
      conditions.push(`severity = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }
    if (targetUserId) {
      params.push(targetUserId);
      conditions.push(`target_user_id = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await query(
      `SELECT COUNT(*)::int AS total FROM admin.security_alerts ${whereClause}`,
      params
    );
    return rows[0].total;
  },

  async updateStatus(id, { status, actorId, resolutionNotes = null }) {
    if (status === 'acknowledged') {
      const { rows } = await query(
        `UPDATE admin.security_alerts
         SET status = 'acknowledged',
             acknowledged_by = $2,
             acknowledged_at = NOW(),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id, actorId]
      );
      return rows[0] || null;
    }

    const { rows } = await query(
      `UPDATE admin.security_alerts
       SET status = 'resolved',
           resolved_by = $2,
           resolved_at = NOW(),
           resolution_notes = $3,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, actorId, resolutionNotes]
    );
    return rows[0] || null;
  },
};

module.exports = SecurityAlert;
