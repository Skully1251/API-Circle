'use strict';

const { pool } = require('../config/db');
const ingestionService = require('../services/ingestionService');

const DEMO_API_ID = '44444444-4444-4444-4444-444444444444';
const DEMO_CONSUMER_ID = '11111111-1111-1111-1111-111111111111';
const DEMO_SUB_ID = '66666666-6666-6666-6666-666666666666';

async function seed() {
  const now = Date.now();
  const sampleEvents = [
    {
      correlationId: 'seed-corr-001',
      apiId: DEMO_API_ID,
      apiSlug: 'weather',
      version: 'v1',
      consumerId: DEMO_CONSUMER_ID,
      subscriptionId: DEMO_SUB_ID,
      endpointPath: '/weather/v1/forecast',
      httpMethod: 'GET',
      statusCode: 200,
      durationMs: 42,
      timestamp: new Date(now - 3600 * 1000 * 2).toISOString(),
    },
    {
      correlationId: 'seed-corr-002',
      apiId: DEMO_API_ID,
      apiSlug: 'weather',
      version: 'v1',
      consumerId: DEMO_CONSUMER_ID,
      subscriptionId: DEMO_SUB_ID,
      endpointPath: '/weather/v1/forecast',
      httpMethod: 'GET',
      statusCode: 200,
      durationMs: 85,
      timestamp: new Date(now - 3600 * 1000).toISOString(),
    },
    {
      correlationId: 'seed-corr-003',
      apiId: DEMO_API_ID,
      apiSlug: 'weather',
      version: 'v1',
      consumerId: DEMO_CONSUMER_ID,
      subscriptionId: DEMO_SUB_ID,
      endpointPath: '/weather/v1/alerts',
      httpMethod: 'GET',
      statusCode: 502,
      durationMs: 310,
      timestamp: new Date(now - 1800 * 1000).toISOString(),
    },
  ];

  const result = await ingestionService.ingestBatch(sampleEvents);
  console.log(`Seeded analytics events: ingested=${result.ingested}, skipped=${result.skipped}`);
}

if (require.main === module) {
  seed()
    .then(() => pool.end())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err.message);
      process.exit(1);
    });
}

module.exports = { seed };
