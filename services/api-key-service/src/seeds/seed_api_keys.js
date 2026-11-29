'use strict';

/**
 * Seeds sample API keys and usage logs for local development and testing.
 * Deterministic dev plaintext keys are hashed with SHA-256 before insertion;
 * plaintext keys are NEVER stored in PostgreSQL.
 */
const { pool } = require('../config/db');
const { hashApiKey } = require('../utils/crypto');

const PLACEHOLDER_CONSUMER_ID = '00000000-0000-0000-0000-000000000010';
const PLACEHOLDER_SUBSCRIPTION_ID = '00000000-0000-0000-0000-000000000020';
const PLACEHOLDER_API_ID = '00000000-0000-0000-0000-000000000001';

const SAMPLE_KEYS = [
  {
    id: '10000000-0000-0000-0000-000000000001',
    consumer_id: PLACEHOLDER_CONSUMER_ID,
    subscription_id: PLACEHOLDER_SUBSCRIPTION_ID,
    api_id: PLACEHOLDER_API_ID,
    plaintext: 'ac_live_dev000000001_0123456789abcdef0123456789abcdef0123456789abcdef',
    name: 'Development Active Key',
    status: 'active',
    expires_at: null,
    revoked_at: null,
    revoked_reason: null,
  },
  {
    id: '10000000-0000-0000-0000-000000000002',
    consumer_id: PLACEHOLDER_CONSUMER_ID,
    subscription_id: PLACEHOLDER_SUBSCRIPTION_ID,
    api_id: PLACEHOLDER_API_ID,
    plaintext: 'ac_live_dev000000002_fedcba9876543210fedcba9876543210fedcba9876543210',
    name: 'Development Revoked Key',
    status: 'revoked',
    expires_at: null,
    revoked_at: '2026-01-15T12:00:00.000Z',
    revoked_reason: 'rotated',
  },
  {
    id: '10000000-0000-0000-0000-000000000003',
    consumer_id: PLACEHOLDER_CONSUMER_ID,
    subscription_id: PLACEHOLDER_SUBSCRIPTION_ID,
    api_id: PLACEHOLDER_API_ID,
    plaintext: 'ac_live_dev000000003_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    name: 'Development Expired Key',
    status: 'expired',
    expires_at: '2025-01-01T00:00:00.000Z',
    revoked_at: null,
    revoked_reason: null,
  },
];

const SAMPLE_USAGE_LOGS = [
  {
    id: '20000000-0000-0000-0000-000000000001',
    api_key_id: '10000000-0000-0000-0000-000000000001',
    endpoint: '/weather/v1/forecast',
    method: 'GET',
    status_code: 200,
    response_time_ms: 42,
    ip_address: '127.0.0.1',
    user_agent: 'api-circle-dev-client/1.0',
  },
  {
    id: '20000000-0000-0000-0000-000000000002',
    api_key_id: '10000000-0000-0000-0000-000000000001',
    endpoint: '/weather/v1/alerts',
    method: 'GET',
    status_code: 200,
    response_time_ms: 31,
    ip_address: '127.0.0.1',
    user_agent: 'api-circle-dev-client/1.0',
  },
];

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const key of SAMPLE_KEYS) {
      const keyPrefix = key.plaintext.slice(0, 12);
      const keyHash = hashApiKey(key.plaintext);

      await client.query(
        `INSERT INTO api_keys.api_keys
           (id, consumer_id, subscription_id, api_id, key_prefix, key_hash,
            name, status, expires_at, revoked_at, revoked_reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (key_hash) DO NOTHING`,
        [
          key.id,
          key.consumer_id,
          key.subscription_id,
          key.api_id,
          keyPrefix,
          keyHash,
          key.name,
          key.status,
          key.expires_at,
          key.revoked_at,
          key.revoked_reason,
        ]
      );
    }

    for (const log of SAMPLE_USAGE_LOGS) {
      await client.query(
        `INSERT INTO api_keys.key_usage_log
           (id, api_key_id, endpoint, method, status_code, response_time_ms, ip_address, user_agent)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [
          log.id,
          log.api_key_id,
          log.endpoint,
          log.method,
          log.status_code,
          log.response_time_ms,
          log.ip_address,
          log.user_agent,
        ]
      );
    }

    await client.query('COMMIT');
    console.log(`  ✔ ${SAMPLE_KEYS.length} sample API keys seeded`);
    console.log(`  ✔ ${SAMPLE_USAGE_LOGS.length} sample key usage logs seeded`);
    console.log('API Key service seed complete.');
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

module.exports = { seed, SAMPLE_KEYS, SAMPLE_USAGE_LOGS };
