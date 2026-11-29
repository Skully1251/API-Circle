'use strict';

process.env.NODE_ENV = 'test';
const { describe, it, beforeEach, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const config = require('../src/config/env');
const { pool } = require('../src/config/db');
const { redis, authRedis } = require('../src/config/redis');

const UsageEvent = require('../src/models/UsageEvent');
const HourlyMetrics = require('../src/models/HourlyMetrics');
const ingestionService = require('../src/services/ingestionService');
const analyticsService = require('../src/services/analyticsService');
const app = require('../src/app');

const CONSUMER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const PROVIDER_ID = '33333333-3333-4333-8333-333333333333';
const ADMIN_ID = '99999999-9999-4999-8999-999999999999';
const API_ID = '44444444-4444-4444-8444-444444444444';
const SUB_ID = '66666666-6666-4666-8666-666666666666';

function signTestJwt({ userId = CONSUMER_ID, email = 'user@apicircle.com', roles = ['consumer'] } = {}) {
  return jwt.sign({ email, roles }, config.jwt.secret, {
    subject: userId,
    issuer: config.jwt.issuer,
    expiresIn: '15m',
  });
}

async function requestApp(method, path, { headers = {}, body } = {}) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, body: json };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

describe('analytics-service', () => {
  beforeEach(() => {
    mock.restoreAll();
    // Default mocks for Redis so tests never require a live Redis server
    mock.method(authRedis, 'get', async () => null);
    mock.method(redis, 'get', async () => null);
    mock.method(redis, 'set', async () => 'OK');
    mock.method(redis, 'ping', async () => 'PONG');
    mock.method(redis, 'pipeline', () => ({
      incrby() { return this; },
      expire() { return this; },
      exec: async () => [],
    }));
  });

  after(async () => {
    mock.restoreAll();
  });

  describe('ingestionService', () => {
    it('normalizes valid ApiInvokedEvent payloads and rejects invalid ones', () => {
      const valid = ingestionService.normalizeEvent({
        correlationId: 'corr-123',
        apiId: API_ID,
        apiSlug: 'weather',
        version: 'v1',
        consumerId: CONSUMER_ID,
        subscriptionId: SUB_ID,
        path: '/weather/v1/forecast',
        method: 'post',
        statusCode: 502,
        durationMs: 145.6,
      });

      assert.equal(valid.consumerId, CONSUMER_ID);
      assert.equal(valid.apiId, API_ID);
      assert.equal(valid.httpMethod, 'POST');
      assert.equal(valid.durationMs, 146);
      assert.equal(valid.isError, true);

      assert.equal(ingestionService.normalizeEvent(null), null);
      assert.equal(ingestionService.normalizeEvent({ consumerId: 'not-a-uuid', statusCode: 200 }), null);
      assert.equal(ingestionService.normalizeEvent({ consumerId: CONSUMER_ID, statusCode: 999 }), null);
    });

    it('ingests valid events in a transaction and skips malformed events', async () => {
      const queries = [];
      const mockClient = {
        query: async (sql) => {
          queries.push(sql);
          return { rowCount: 1 };
        },
        release: mock.fn(),
      };
      mock.method(pool, 'connect', async () => mockClient);
      mock.method(UsageEvent, 'insertBatch', async () => 1);
      mock.method(HourlyMetrics, 'upsertApiMetricsBatch', async () => 1);
      mock.method(HourlyMetrics, 'upsertConsumerMetricsBatch', async () => 1);

      const result = await ingestionService.ingestBatch([
        { consumerId: CONSUMER_ID, apiId: API_ID, statusCode: 200, durationMs: 30 },
        { consumerId: 'bad', statusCode: 200 },
      ]);

      assert.deepEqual(result, { ingested: 1, skipped: 1 });
      assert.equal(queries[0], 'BEGIN');
      assert.equal(queries[1], 'COMMIT');
      assert.equal(mockClient.release.mock.callCount(), 1);
    });

    it('rolls back transaction if batch insert fails', async () => {
      const queries = [];
      const mockClient = {
        query: async (sql) => {
          queries.push(sql);
          return { rowCount: 0 };
        },
        release: mock.fn(),
      };
      mock.method(pool, 'connect', async () => mockClient);
      mock.method(UsageEvent, 'insertBatch', async () => {
        throw new Error('DB write error');
      });

      await assert.rejects(
        () => ingestionService.ingestBatch([{ consumerId: CONSUMER_ID, statusCode: 200, durationMs: 10 }]),
        /DB write error/
      );
      assert.deepEqual(queries, ['BEGIN', 'ROLLBACK']);
      assert.equal(mockClient.release.mock.callCount(), 1);
    });
  });

  describe('analyticsService', () => {
    it('validates time range parameters', () => {
      assert.throws(() => analyticsService.resolveTimeRange({ window: '99d' }), /window must be one of/);
      assert.throws(() => analyticsService.resolveTimeRange({ granularity: 'minute' }), /granularity must be/);
      assert.throws(
        () => analyticsService.resolveTimeRange({ from: '2026-11-29T10:00:00Z', to: '2026-11-28T10:00:00Z' }),
        /earlier than or equal/
      );
    });

    it('returns cached API usage when present in Redis', async () => {
      const cachedPayload = { apiId: API_ID, summary: { totalRequests: 42 } };
      mock.method(redis, 'get', async () => JSON.stringify(cachedPayload));
      const summarySpy = mock.method(UsageEvent, 'getApiSummary', async () => ({}));

      const result = await analyticsService.getApiUsage(API_ID, { window: '24h' });
      assert.deepEqual(result, cachedPayload);
      assert.equal(summarySpy.mock.callCount(), 0);
    });
  });

  describe('HTTP REST APIs', () => {
    it('GET /health returns 200 when postgres and redis are up', async () => {
      mock.method(pool, 'query', async () => ({ rows: [{ '?column?': 1 }] }));
      const res = await requestApp('GET', '/health');
      assert.equal(res.status, 200);
      assert.equal(res.body.service, 'analytics-service');
      assert.equal(res.body.checks.postgres, 'up');
      assert.equal(res.body.checks.redis, 'up');
    });

    it('GET /health returns 503 when postgres is down', async () => {
      mock.method(pool, 'query', async () => {
        throw new Error('pg down');
      });
      const res = await requestApp('GET', '/health');
      assert.equal(res.status, 503);
      assert.equal(res.body.status, 'degraded');
      assert.equal(res.body.checks.postgres, 'down');
    });

    it('GET /api/v1/analytics/apis/:apiId/usage enforces auth, role, and UUID validation', async () => {
      const noAuth = await requestApp('GET', `/api/v1/analytics/apis/${API_ID}/usage`);
      assert.equal(noAuth.status, 401);

      const consumerToken = signTestJwt({ userId: CONSUMER_ID, roles: ['consumer'] });
      const forbidden = await requestApp('GET', `/api/v1/analytics/apis/${API_ID}/usage`, {
        headers: { Authorization: `Bearer ${consumerToken}` },
      });
      assert.equal(forbidden.status, 403);

      const providerToken = signTestJwt({ userId: PROVIDER_ID, roles: ['provider'] });
      const invalidUuid = await requestApp('GET', '/api/v1/analytics/apis/not-a-uuid/usage', {
        headers: { Authorization: `Bearer ${providerToken}` },
      });
      assert.equal(invalidUuid.status, 400);
      assert.equal(invalidUuid.body.code, 'VALIDATION_ERROR');
    });

    it('GET /api/v1/analytics/apis/:apiId/usage returns aggregated metrics and percentiles', async () => {
      const providerToken = signTestJwt({ userId: PROVIDER_ID, roles: ['provider'] });
      mock.method(UsageEvent, 'getApiSummary', async () => ({
        total_requests: '100',
        success_requests: '95',
        client_error_requests: '3',
        server_error_requests: '2',
        avg_latency_ms: '45.50',
        p50_latency_ms: '40.00',
        p95_latency_ms: '120.00',
        p99_latency_ms: '250.00',
        min_latency_ms: 5,
        max_latency_ms: 400,
      }));
      mock.method(UsageEvent, 'getApiTimeSeries', async () => [
        { bucket_start: '2026-11-29T07:00:00.000Z', total_requests: '100', error_requests: '5', avg_latency_ms: '45.50', p95_latency_ms: '120.00' },
      ]);
      mock.method(UsageEvent, 'getApiStatusBreakdown', async () => [
        { status_code: 200, count: '95' },
        { status_code: 429, count: '3' },
        { status_code: 502, count: '2' },
      ]);

      const res = await requestApp('GET', `/api/v1/analytics/apis/${API_ID}/usage?window=24h`, {
        headers: { Authorization: `Bearer ${providerToken}` },
      });

      assert.equal(res.status, 200);
      assert.equal(res.body.apiId, API_ID);
      assert.equal(res.body.summary.totalRequests, 100);
      assert.equal(res.body.summary.errorRate, 5);
      assert.equal(res.body.summary.p50LatencyMs, 40);
      assert.equal(res.body.summary.p95LatencyMs, 120);
      assert.equal(res.body.summary.p99LatencyMs, 250);
      assert.equal(res.body.statusBreakdown.length, 3);
      assert.equal(res.body.timeSeries.length, 1);
    });

    it('GET /api/v1/analytics/apis/:apiId/endpoints and /logs work for provider', async () => {
      const providerToken = signTestJwt({ userId: PROVIDER_ID, roles: ['provider'] });
      mock.method(UsageEvent, 'getApiTopEndpoints', async () => [
        { endpoint_path: '/forecast', http_method: 'GET', total_requests: '80', error_requests: '4', avg_latency_ms: '35.00', p95_latency_ms: '90.00' },
      ]);
      mock.method(UsageEvent, 'getApiLogs', async () => [
        {
          id: '77777777-7777-4777-8777-777777777777',
          correlation_id: 'corr-1',
          api_slug: 'weather',
          api_version: 'v1',
          consumer_id: CONSUMER_ID,
          subscription_id: SUB_ID,
          endpoint_path: '/forecast',
          http_method: 'GET',
          status_code: 200,
          duration_ms: 35,
          is_error: false,
          occurred_at: '2026-11-29T07:00:00.000Z',
        },
      ]);

      const epRes = await requestApp('GET', `/api/v1/analytics/apis/${API_ID}/endpoints`, {
        headers: { Authorization: `Bearer ${providerToken}` },
      });
      assert.equal(epRes.status, 200);
      assert.equal(epRes.body.endpoints[0].errorRate, 5);

      const logRes = await requestApp('GET', `/api/v1/analytics/apis/${API_ID}/logs?statusCode=200`, {
        headers: { Authorization: `Bearer ${providerToken}` },
      });
      assert.equal(logRes.status, 200);
      assert.equal(logRes.body.logs.length, 1);

      const badLogRes = await requestApp('GET', `/api/v1/analytics/apis/${API_ID}/logs?statusCode=999`, {
        headers: { Authorization: `Bearer ${providerToken}` },
      });
      assert.equal(badLogRes.status, 400);
    });

    it('GET /api/v1/analytics/consumers/:consumerId/usage enforces ownership or admin', async () => {
      const otherToken = signTestJwt({ userId: OTHER_USER_ID, roles: ['consumer'] });
      const denied = await requestApp('GET', `/api/v1/analytics/consumers/${CONSUMER_ID}/usage`, {
        headers: { Authorization: `Bearer ${otherToken}` },
      });
      assert.equal(denied.status, 403);

      mock.method(UsageEvent, 'getConsumerSummary', async () => ({
        total_requests: '50',
        success_requests: '48',
        error_requests: '2',
        avg_latency_ms: '30.00',
        p50_latency_ms: '28.00',
        p95_latency_ms: '75.00',
        p99_latency_ms: '110.00',
      }));
      mock.method(UsageEvent, 'getConsumerApiBreakdown', async () => [
        { api_id: API_ID, api_slug: 'weather', subscription_id: SUB_ID, total_requests: '50', error_requests: '2', avg_latency_ms: '30.00', p95_latency_ms: '75.00' },
      ]);
      mock.method(UsageEvent, 'getConsumerTimeSeries', async () => []);

      const ownerToken = signTestJwt({ userId: CONSUMER_ID, roles: ['consumer'] });
      const ok = await requestApp('GET', `/api/v1/analytics/consumers/${CONSUMER_ID}/usage`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.body.summary.totalRequests, 50);
      assert.equal(ok.body.apis.length, 1);
    });

    it('GET /api/v1/analytics/overview is restricted to admin', async () => {
      const providerToken = signTestJwt({ userId: PROVIDER_ID, roles: ['provider'] });
      const forbidden = await requestApp('GET', '/api/v1/analytics/overview', {
        headers: { Authorization: `Bearer ${providerToken}` },
      });
      assert.equal(forbidden.status, 403);

      const adminToken = signTestJwt({ userId: ADMIN_ID, roles: ['admin'] });
      mock.method(UsageEvent, 'getPlatformOverview', async () => ({
        summary: {
          total_requests: '500',
          active_apis: '4',
          active_consumers: '12',
          error_requests: '10',
          avg_latency_ms: '42.00',
          p50_latency_ms: '38.00',
          p95_latency_ms: '110.00',
          p99_latency_ms: '210.00',
        },
        topApis: [],
      }));

      const ok = await requestApp('GET', '/api/v1/analytics/overview', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.body.summary.totalRequests, 500);
      assert.equal(ok.body.summary.errorRate, 2);
    });

    it('POST /api/v1/internal/analytics/events ingests batch and validates payload', async () => {
      const bad = await requestApp('POST', '/api/v1/internal/analytics/events', { body: { events: [] } });
      assert.equal(bad.status, 400);

      mock.method(ingestionService, 'ingestBatch', async (events) => ({
        ingested: events.length,
        skipped: 0,
      }));
      const ok = await requestApp('POST', '/api/v1/internal/analytics/events', {
        body: { events: [{ consumerId: CONSUMER_ID, statusCode: 200, durationMs: 20 }] },
      });
      assert.equal(ok.status, 202);
      assert.deepEqual(ok.body, { ingested: 1, skipped: 0 });
    });

    it('returns 404 for unknown routes', async () => {
      const res = await requestApp('GET', '/api/v1/analytics/unknown');
      assert.equal(res.status, 404);
      assert.equal(res.body.code, 'NOT_FOUND');
    });
  });
});
