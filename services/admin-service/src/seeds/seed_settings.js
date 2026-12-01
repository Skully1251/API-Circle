'use strict';

const { pool } = require('../config/db');

const DEFAULT_SETTINGS = [
  {
    key: 'maintenance_mode',
    value: { enabled: false, message: 'Platform is operating normally' },
    description: 'Toggle platform-wide maintenance mode',
  },
  {
    key: 'registration_enabled',
    value: { enabled: true, allowedRoles: ['consumer', 'provider'] },
    description: 'Controls whether public self-registration is enabled',
  },
  {
    key: 'default_rate_limits',
    value: { freeRequestsPerSecond: 5, freeMonthlyQuota: 10000 },
    description: 'Default rate limit and quota thresholds for new free-tier API plans',
  },
  {
    key: 'security_policy',
    value: { maxFailedLogins: 5, lockoutMinutes: 15, requireHttpsProviderUrls: true },
    description: 'Platform-wide security and SSRF enforcement policies',
  },
];

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const item of DEFAULT_SETTINGS) {
      await client.query(
        `INSERT INTO admin.platform_settings (key, value, description)
         VALUES ($1, $2::jsonb, $3)
         ON CONFLICT (key) DO NOTHING`,
        [item.key, JSON.stringify(item.value), item.description]
      );
    }
    await client.query('COMMIT');
    console.log('Admin service default settings seeded.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  seed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err.message);
      process.exit(1);
    });
}

module.exports = { seed };
