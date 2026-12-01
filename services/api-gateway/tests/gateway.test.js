'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

function sha256(str) {
  return createHash('sha256').update(str).digest('hex');
}

// ─── Helper: build a fake Express req/res/next ───
function mockReq(overrides = {}) {
  return {
    headers: {},
    params: {},
    originalUrl: '/',
    method: 'GET',
    ip: '127.0.0.1',
    correlationId: 'test-corr-id',
    pipe: () => {},
    on: () => {},
    ...overrides,
  };
}

function mockRes() {
  const res = {
    statusCode: 200,
    _headers: {},
    setHeader(k, v) { res._headers[k.toLowerCase()] = v; },
    getHeader(k) { return res._headers[k.toLowerCase()]; },
    status(code) { res.statusCode = code; return res; },
    json(body) { res._body = body; return res; },
    end() { return res; },
  };
  return res;
}

// ═══════════════════════════════════════════
// 1. Correlation ID middleware
// ═══════════════════════════════════════════
describe('correlationId middleware', () => {
  const correlationId = require('../src/middlewares/correlationId');

  it('generates a UUID when no header is present', (_, done) => {
    const req = mockReq();
    const res = mockRes();
    correlationId(req, res, () => {
      assert.ok(req.correlationId);
      assert.match(req.correlationId, /^[0-9a-f]{8}-[0-9a-f]{4}-/);
      assert.equal(res._headers['x-correlation-id'], req.correlationId);
      done();
    });
  });

  it('preserves an existing x-correlation-id header', (_, done) => {
    const req = mockReq({ headers: { 'x-correlation-id': 'existing-id-123' } });
    const res = mockRes();
    correlationId(req, res, () => {
      assert.equal(req.correlationId, 'existing-id-123');
      assert.equal(res._headers['x-correlation-id'], 'existing-id-123');
      done();
    });
  });
});

// ═══════════════════════════════════════════
// 2. extractCredential middleware
// ═══════════════════════════════════════════
describe('extractCredential middleware', () => {
  const extractCredential = require('../src/middlewares/extractCredential');

  it('extracts key from x-api-circle-key header', (_, done) => {
    const req = mockReq({ headers: { 'x-api-circle-key': 'ac_live_test_123' } });
    const res = mockRes();
    extractCredential(req, res, (err) => {
      assert.equal(err, undefined);
      assert.equal(req.apiKey, 'ac_live_test_123');
      done();
    });
  });

  it('falls back to x-api-key header', (_, done) => {
    const req = mockReq({ headers: { 'x-api-key': 'fallback-key' } });
    const res = mockRes();
    extractCredential(req, res, (err) => {
      assert.equal(err, undefined);
      assert.equal(req.apiKey, 'fallback-key');
      done();
    });
  });

  it('returns 401 when no API key is provided', (_, done) => {
    const req = mockReq();
    const res = mockRes();
    extractCredential(req, res, (err) => {
      assert.equal(err.statusCode, 401);
      assert.equal(err.code, 'API_KEY_MISSING');
      done();
    });
  });

  it('rejects empty string API key', (_, done) => {
    const req = mockReq({ headers: { 'x-api-key': '   ' } });
    const res = mockRes();
    extractCredential(req, res, (err) => {
      assert.equal(err.statusCode, 401);
      assert.equal(err.code, 'API_KEY_MISSING');
      done();
    });
  });

  it('trims whitespace from the key', (_, done) => {
    const req = mockReq({ headers: { 'x-api-key': '  spaced-key  ' } });
    const res = mockRes();
    extractCredential(req, res, (err) => {
      assert.equal(err, undefined);
      assert.equal(req.apiKey, 'spaced-key');
      done();
    });
  });
});

// ═══════════════════════════════════════════
// 3. errorHandler middleware
// ═══════════════════════════════════════════
describe('errorHandler middleware', () => {
  const errorHandler = require('../src/middlewares/errorHandler');
  const AppError = require('../src/utils/AppError');

  it('returns structured JSON for operational errors', () => {
    const err = new AppError('Not found', 404, 'NOT_FOUND');
    const req = mockReq();
    const res = mockRes();

    errorHandler(err, req, res, () => {});
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res._body, { error: 'Not found', code: 'NOT_FOUND' });
  });

  it('returns structured JSON for rate limit errors', () => {
    const err = new AppError('Rate limit exceeded', 429, 'RATE_LIMIT_EXCEEDED');
    const req = mockReq();
    const res = mockRes();

    errorHandler(err, req, res, () => {});
    assert.equal(res.statusCode, 429);
    assert.deepEqual(res._body, {
      error: 'Rate limit exceeded',
      code: 'RATE_LIMIT_EXCEEDED',
    });
  });

  it('hides stack traces for non-operational errors', () => {
    const err = new Error('Unexpected crash');
    const req = mockReq();
    const res = mockRes();

    errorHandler(err, req, res, () => {});
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res._body, {
      error: 'Internal server error',
      code: 'INTERNAL_ERROR',
    });
  });
});

// ═══════════════════════════════════════════
// 4. AppError
// ═══════════════════════════════════════════
describe('AppError', () => {
  const AppError = require('../src/utils/AppError');

  it('sets statusCode, code, and isOperational', () => {
    const err = new AppError('Test error', 422, 'TEST_CODE');
    assert.equal(err.message, 'Test error');
    assert.equal(err.statusCode, 422);
    assert.equal(err.code, 'TEST_CODE');
    assert.equal(err.isOperational, true);
    assert.ok(err instanceof Error);
    assert.ok(err.stack);
  });

  it('defaults to 500 and INTERNAL_ERROR', () => {
    const err = new AppError('oops');
    assert.equal(err.statusCode, 500);
    assert.equal(err.code, 'INTERNAL_ERROR');
  });
});

// ═══════════════════════════════════════════
// 5. telemetryService — buildUsageEvent
// ═══════════════════════════════════════════
describe('telemetryService.buildUsageEvent', () => {
  const { buildUsageEvent } = require('../src/services/telemetryService');

  it('builds a valid ApiInvokedEvent payload', () => {
    const req = mockReq({
      correlationId: 'corr-123',
      params: { slug: 'weather', version: 'v1' },
      proxyPath: '/forecast',
      method: 'GET',
      headers: { 'content-length': '0', 'user-agent': 'TestAgent/1.0' },
      keyMetadata: {
        id: 'key-1',
        consumerId: 'consumer-1',
        subscriptionId: 'sub-1',
        apiId: 'api-1',
      },
    });
    const res = mockRes();
    res.statusCode = 200;

    const event = buildUsageEvent(req, res, 42);

    assert.equal(event.correlationId, 'corr-123');
    assert.equal(event.apiSlug, 'weather');
    assert.equal(event.version, 'v1');
    assert.equal(event.consumerId, 'consumer-1');
    assert.equal(event.subscriptionId, 'sub-1');
    assert.equal(event.apiKeyId, 'key-1');
    assert.equal(event.httpMethod, 'GET');
    assert.equal(event.statusCode, 200);
    assert.equal(event.durationMs, 42);
    assert.equal(event.endpointPath, '/forecast');
    assert.ok(event.timestamp);
  });

  it('handles missing keyMetadata gracefully', () => {
    const req = mockReq({ params: { slug: 'test', version: 'v2' } });
    const res = mockRes();
    res.statusCode = 401;

    const event = buildUsageEvent(req, res, 5);

    assert.equal(event.consumerId, null);
    assert.equal(event.subscriptionId, null);
    assert.equal(event.statusCode, 401);
  });
});

// ═══════════════════════════════════════════
// 6. Config — env.js
// ═══════════════════════════════════════════
describe('config/env', () => {
  const config = require('../src/config/env');

  it('exports expected structure', () => {
    assert.equal(typeof config.port, 'number');
    assert.equal(typeof config.redisUrl, 'string');
    assert.ok(Array.isArray(config.kafka.brokers));
    assert.equal(typeof config.kafka.usageTopic, 'string');
    assert.equal(typeof config.services.auth, 'string');
    assert.equal(typeof config.services.catalog, 'string');
    assert.equal(typeof config.defaults.rateLimitPerSecond, 'number');
    assert.equal(typeof config.defaults.upstreamTimeoutMs, 'number');
  });

  it('has correct defaults', () => {
    assert.equal(config.port, 3000);
    assert.equal(config.kafka.usageTopic, 'api.usage.events');
    assert.equal(config.kafka.clientId, 'api-gateway');
  });
});

// ═══════════════════════════════════════════
// 7. Redis key schema
// ═══════════════════════════════════════════
describe('Redis KEYS helpers', () => {
  const { KEYS } = require('../src/config/redis');

  it('generates correct apikey:hash key', () => {
    assert.equal(KEYS.apiKeyHash('abc123'), 'apikey:hash:abc123');
  });

  it('generates correct catalog:route key', () => {
    assert.equal(KEYS.route('weather', 'v1'), 'catalog:route:weather:v1');
  });

  it('generates correct ratelimit:tb key', () => {
    assert.equal(
      KEYS.rateLimitBucket('sub-uuid'),
      'ratelimit:tb:sub-uuid'
    );
  });

  it('generates correct sub:quota key', () => {
    assert.equal(KEYS.quota('sub-uuid'), 'sub:quota:sub-uuid');
  });

  it('generates correct sub:subscription key', () => {
    assert.equal(
      KEYS.subscription('sub-uuid'),
      'sub:subscription:sub-uuid'
    );
  });

  it('TTLs match AGENT.md specification', () => {
    assert.equal(KEYS.API_KEY_TTL, 300);        // 5 min
    assert.equal(KEYS.ROUTE_TTL, 600);           // 10 min
    assert.equal(KEYS.RATE_LIMIT_TTL, 60);       // 60s
    assert.equal(KEYS.QUOTA_TTL, 35 * 86400);   // 35 days
  });
});

// ═══════════════════════════════════════════
// 8. proxyController — handleDataPlaneProxy (route not found)
// ═══════════════════════════════════════════
describe('proxyController.handleDataPlaneProxy', () => {
  // This requires Redis; we can test the "route not found" path since
  // Redis.get returns null for unknown keys, triggering the 404 path.
  const { handleDataPlaneProxy } = require('../src/controllers/proxyController');

  it('returns 404 when route is not found in Redis', async () => {
    const req = mockReq({
      params: { slug: 'nonexistent', version: 'v99' },
      originalUrl: '/nonexistent/v99/test',
      apiKey: 'test-key',
      keyMetadata: {
        id: 'k1',
        consumerId: 'c1',
        subscriptionId: 's1',
        apiId: 'a1',
        status: 'active',
      },
    });
    const res = mockRes();

    await new Promise((resolve) => {
      handleDataPlaneProxy(req, res, (err) => {
        assert.equal(err.statusCode, 404);
        assert.equal(err.code, 'ROUTE_NOT_FOUND');
        resolve();
      });
    });
  });
});
