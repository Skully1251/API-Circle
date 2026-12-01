'use strict';

const { query } = require('../config/db');

const PlatformSetting = {
  async findAll() {
    const { rows } = await query(
      'SELECT * FROM admin.platform_settings ORDER BY key ASC'
    );
    return rows;
  },

  async findByKey(key) {
    const { rows } = await query(
      'SELECT * FROM admin.platform_settings WHERE key = $1',
      [key]
    );
    return rows[0] || null;
  },

  async upsert({ key, value, description = null, updatedBy = null }) {
    const { rows } = await query(
      `INSERT INTO admin.platform_settings (key, value, description, updated_by)
       VALUES ($1, $2::jsonb, $3, $4)
       ON CONFLICT (key) DO UPDATE SET
         value = EXCLUDED.value,
         description = COALESCE(EXCLUDED.description, admin.platform_settings.description),
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING *`,
      [key, JSON.stringify(value), description, updatedBy]
    );
    return rows[0];
  },
};

module.exports = PlatformSetting;
