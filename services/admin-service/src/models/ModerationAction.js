'use strict';

const { query } = require('../config/db');

const ModerationAction = {
  async create({
    targetType,
    targetId,
    action,
    reason,
    notes = null,
    moderatorId,
    status = 'active',
  }) {
    const { rows } = await query(
      `INSERT INTO admin.moderation_actions
         (target_type, target_id, action, reason, notes, moderator_id, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [targetType, targetId, action, reason, notes, moderatorId, status]
    );
    return rows[0];
  },

  async findById(id) {
    const { rows } = await query(
      'SELECT * FROM admin.moderation_actions WHERE id = $1',
      [id]
    );
    return rows[0] || null;
  },

  async findAll({ targetType, targetId, action, status, limit = 50, offset = 0 } = {}) {
    const conditions = [];
    const params = [];

    if (targetType) {
      params.push(targetType);
      conditions.push(`target_type = $${params.length}`);
    }
    if (targetId) {
      params.push(targetId);
      conditions.push(`target_id = $${params.length}`);
    }
    if (action) {
      params.push(action);
      conditions.push(`action = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit, offset);

    const { rows } = await query(
      `SELECT * FROM admin.moderation_actions
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    return rows;
  },

  async countAll({ targetType, targetId, action, status } = {}) {
    const conditions = [];
    const params = [];

    if (targetType) {
      params.push(targetType);
      conditions.push(`target_type = $${params.length}`);
    }
    if (targetId) {
      params.push(targetId);
      conditions.push(`target_id = $${params.length}`);
    }
    if (action) {
      params.push(action);
      conditions.push(`action = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await query(
      `SELECT COUNT(*)::int AS total FROM admin.moderation_actions ${whereClause}`,
      params
    );
    return rows[0].total;
  },

  async resolve(id, { status = 'resolved', resolvedBy, resolutionNotes = null }) {
    const { rows } = await query(
      `UPDATE admin.moderation_actions
       SET status = $2,
           resolved_by = $3,
           resolved_at = NOW(),
           resolution_notes = $4,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, status, resolvedBy, resolutionNotes]
    );
    return rows[0] || null;
  },
};

module.exports = ModerationAction;
