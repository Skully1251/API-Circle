'use strict';

process.env.NODE_ENV = 'test';
const { describe, it, beforeEach, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const config = require('../src/config/env');
const db = require('../src/config/db');
const { redis, authRedis } = require('../src/config/redis');
const rabbitmq = require('../src/utils/rabbitmq');
const { generateApiKey, hashApiKey } = require('../src/utils/crypto');
const ApiKey = require('../src/models/ApiKey');
const KeyUsageLog = require('../src/models/KeyUsageLog');
const apiKeyService = require('../src/services/apiKeyService');
const app = require('../src/app');

const CONSUMER_ID = '11111111-1111-1111-1111-111111111111';
const OTHER_USER_ID = '22222222-2222-2222-2222-222222222222';
const ADMIN_ID = '99999999-9999-9999-9999-999999999999';
const SUBSCRIPTION_ID = '33333333-3333-3333-3333-333333333333';
const API_ID = '44444444-4444-4444-4444-444444444444';
const KEY_ID = '55555555-5555-5555-5555-555555555555';
const NEW_KEY_ID = '66666666-6666-6666-6666-666666666666';

function signTestJwt({ userId = CONSUMER_ID, email = 'dev@apicircle.com', roles = ['consumer'] } = {}) {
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
    const json = await res.json();
    return { status: res.status, body: json };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

describe('Crypto utility', () => {
  it('generates dual-token API keys with ac_live_ prefix, 12-char keyPrefix, and SHA-256 hash', () => {
    const { plaintextKey, keyPrefix, keyHash } = generateApiKey();
    assert.match(plaintextKey, /^ac_live_[0-9a-f]{12}_[0-9a-f]{48}$/);
    assert.equal(keyPrefix.length, 12);
    assert.equal(keyPrefix, plaintextKey.slice(0, 12));
    assert.equal(keyHash.length, 64);
    assert.equal(keyHash, hashApiKey(plaintextKey));
  });
});

describe('ApiKeyService', () => {
  beforeEach(() => {
    mock.restoreAll();
  });

  it('issues a new API key, stores only hash/prefix, and caches metadata in Redis', async () => {
    let capturedCreateArg;
    mock.method(ApiKey, 'create', async (data) => {
      capturedCreateArg = data;
      return {
        id: KEY_ID,
        consumer_id: data.consumerId,
        subscription_id: data.subscriptionId,
        api_id: data.apiId,
        key_prefix: data.keyPrefix,
        name: data.name,
        status: 'active',
        expires_at: null,
        created_at: '2026-01-01T00:00:00.000Z',
      };
    });
    const setSpy = mock.method(redis, 'set', async () => 'OK');
    const delSpy = mock.method(redis, 'del', async () => 1);

    const result = await apiKeyService.issueKey({
      consumerId: CONSUMER_ID,
      subscriptionId: SUBSCRIPTION_ID,
      apiId: API_ID,
      name: 'Production Key',
      plan: 'pro',
    });

    assert.match(result.apiKey, /^ac_live_[0-9a-f]{12}_[0-9a-f]{48}$/);
    assert.equal(result.keyPrefix, result.apiKey.slice(0, 12));
    assert.equal(capturedCreateArg.keyHash, hashApiKey(result.apiKey));
    assert.equal(capturedCreateArg.keyPrefix, result.keyPrefix);
    assert.equal(setSpy.mock.calls.length, 2); // hash + status
    assert.equal(delSpy.mock.calls.length, 1); // consumer cache invalidation
  });

  it('rejects issuing a key with a past expiresAt', async () => {
    await assert.rejects(
      () =>
        apiKeyService.issueKey({
          consumerId: CONSUMER_ID,
          subscriptionId: SUBSCRIPTION_ID,
          apiId: API_ID,
          expiresAt: '2020-01-01T00:00:00.000Z',
        }),
      (err) => err.statusCode === 400 && err.code === 'VALIDATION_ERROR'
    );
  });

  it('returns consumer keys from Redis on cache hit without querying PostgreSQL', async () => {
    const cached = [{ id: KEY_ID, key_prefix: 'ac_live_1234', status: 'active' }];
    mock.method(redis, 'get', async () => JSON.stringify(cached));
    const dbSpy = mock.method(ApiKey, 'findByConsumer', async () => []);

    const keys = await apiKeyService.listConsumerKeys(CONSUMER_ID);
    assert.deepEqual(keys, cached);
    assert.equal(dbSpy.mock.calls.length, 0);
  });

  it('rotates an active key in a transaction and evicts old Redis caches', async () => {
    const oldHash = 'a'.repeat(64);
    mock.method(ApiKey, 'findById', async () => ({
      id: KEY_ID,
      consumer_id: CONSUMER_ID,
      subscription_id: SUBSCRIPTION_ID,
      api_id: API_ID,
      key_prefix: 'ac_live_1111',
      name: 'Prod Key',
      status: 'active',
      expires_at: null,
    }));

    const fakeClient = {
      query: mock.fn(async (sql) => {
        if (sql.includes('UPDATE api_keys.api_keys')) {
          return {
            rowCount: 1,
            rows: [{ id: KEY_ID, consumer_id: CONSUMER_ID, key_prefix: 'ac_live_1111', key_hash: oldHash }],
          };
        }
        if (sql.includes('INSERT INTO api_keys.api_keys')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: NEW_KEY_ID,
                consumer_id: CONSUMER_ID,
                subscription_id: SUBSCRIPTION_ID,
                api_id: API_ID,
                key_prefix: 'ac_live_2222',
                name: 'Prod Key',
                status: 'active',
                expires_at: null,
                created_at: '2026-01-02T00:00:00.000Z',
              },
            ],
          };
        }
        return { rowCount: 0, rows: [] };
      }),
      release: mock.fn(),
    };
    mock.method(db, 'getClient', async () => fakeClient);
    const delSpy = mock.method(redis, 'del', async () => 1);
    const setSpy = mock.method(redis, 'set', async () => 'OK');

    const rotated = await apiKeyService.rotateKey(KEY_ID, { actorId: CONSUMER_ID });
    assert.equal(rotated.id, NEW_KEY_ID);
    assert.equal(rotated.rotatedFromId, KEY_ID);
    assert.match(rotated.apiKey, /^ac_live_[0-9a-f]{12}_[0-9a-f]{48}$/);
    assert.equal(delSpy.mock.calls.length, 1);
    assert.equal(setSpy.mock.calls.length, 2);
    assert.equal(fakeClient.release.mock.calls.length, 1);
  });

  it('revokes an API key and immediately evicts Redis caches', async () => {
    mock.method(ApiKey, 'findById', async () => ({
      id: KEY_ID,
      consumer_id: CONSUMER_ID,
      status: 'active',
    }));
    mock.method(ApiKey, 'revoke', async () => ({
      id: KEY_ID,
      consumer_id: CONSUMER_ID,
      key_prefix: 'ac_live_1234',
      key_hash: 'b'.repeat(64),
      status: 'revoked',
      revoked_at: '2026-01-02T00:00:00.000Z',
      revoked_reason: 'compromised',
    }));
    const delSpy = mock.method(redis, 'del', async () => 4);

    const revoked = await apiKeyService.revokeKey(KEY_ID, {
      reason: 'compromised',
      actorId: CONSUMER_ID,
    });
    assert.equal(revoked.status, 'revoked');
    assert.equal(delSpy.mock.calls.length, 1);
  });

  it('revokes all keys for a subscription and evicts each from Redis', async () => {
    mock.method(ApiKey, 'revokeBySubscriptionReturning', async () => [
      { id: KEY_ID, consumer_id: CONSUMER_ID, key_prefix: 'ac_live_1111', key_hash: 'c'.repeat(64) },
      { id: NEW_KEY_ID, consumer_id: CONSUMER_ID, key_prefix: 'ac_live_2222', key_hash: 'd'.repeat(64) },
    ]);
    const delSpy = mock.method(redis, 'del', async () => 4);

    const result = await apiKeyService.revokeSubscriptionKeys(SUBSCRIPTION_ID);
    assert.equal(result.revokedCount, 2);
    assert.equal(delSpy.mock.calls.length, 2);
  });

  it('validates an active API key from Redis cache without hitting DB', async () => {
    const cachedMeta = {
      id: KEY_ID,
      consumerId: CONSUMER_ID,
      subscriptionId: SUBSCRIPTION_ID,
      apiId: API_ID,
      plan: 'pro',
      name: 'My Key',
      status: 'active',
      expiresAt: null,
    };
    mock.method(redis, 'get', async () => JSON.stringify(cachedMeta));
    const dbSpy = mock.method(ApiKey, 'findByHash', async () => null);

    const res = await apiKeyService.validateApiKey('ac_live_1234567890ab_secret');
    assert.equal(res.valid, true);
    assert.equal(res.key.id, KEY_ID);
    assert.equal(res.user.id, CONSUMER_ID);
    assert.equal(res.user.name, 'My Key');
    assert.equal(dbSpy.mock.calls.length, 0);
  });

  it('falls back to DB on Redis miss and caches valid key', async () => {
    mock.method(redis, 'get', async () => null);
    mock.method(ApiKey, 'findByHash', async () => ({
      id: KEY_ID,
      consumer_id: CONSUMER_ID,
      subscription_id: SUBSCRIPTION_ID,
      api_id: API_ID,
      name: 'Fallback Key',
      status: 'active',
      expires_at: null,
    }));
    const setSpy = mock.method(redis, 'set', async () => 'OK');

    const res = await apiKeyService.validateApiKey('ac_live_1234567890ab_secret');
    assert.equal(res.valid, true);
    assert.equal(setSpy.mock.calls.length, 2);
  });

  it('rejects expired keys, marks them expired in DB, and evicts Redis', async () => {
    mock.method(redis, 'get', async () =>
      JSON.stringify({
        id: KEY_ID,
        consumerId: CONSUMER_ID,
        status: 'active',
        expiresAt: '2020-01-01T00:00:00.000Z',
      })
    );
    const markSpy = mock.method(ApiKey, 'markExpired', async () => ({ id: KEY_ID, status: 'expired' }));
    const delSpy = mock.method(redis, 'del', async () => 1);

    const res = await apiKeyService.validateApiKey('ac_live_1234567890ab_secret');
    assert.equal(res.valid, false);
    assert.equal(res.reason, 'API key has expired');
    assert.equal(markSpy.mock.calls.length, 1);
    assert.equal(delSpy.mock.calls.length, 1);
  });
});

describe('RabbitMQ RPC handler', () => {
  beforeEach(() => {
    mock.restoreAll();
  });

  it('replies with validation result and acks message', async () => {
    mock.method(apiKeyService, 'validateApiKey', async () => ({
      valid: true,
      user: { id: CONSUMER_ID, email: null, name: 'Test' },
    }));

    const sent = [];
    const acked = [];
    const fakeChannel = {
      sendToQueue: (queue, buf, opts) => sent.push({ queue, data: JSON.parse(buf.toString()), opts }),
      ack: (msg) => acked.push(msg),
    };
    const msg = {
      content: Buffer.from(JSON.stringify({ apiKey: 'ac_live_123_abc' })),
      properties: { replyTo: 'amq.gen-reply', correlationId: 'corr-1' },
    };

    await rabbitmq.handleValidationMessage(msg, fakeChannel);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].queue, 'amq.gen-reply');
    assert.equal(sent[0].opts.correlationId, 'corr-1');
    assert.equal(sent[0].data.valid, true);
    assert.equal(acked.length, 1);
  });

  it('handles malformed JSON gracefully and acks message', async () => {
    const sent = [];
    const acked = [];
    const fakeChannel = {
      sendToQueue: (queue, buf, opts) => sent.push({ queue, data: JSON.parse(buf.toString()), opts }),
      ack: (msg) => acked.push(msg),
    };
    const msg = {
      content: Buffer.from('{bad-json'),
      properties: { replyTo: 'amq.gen-reply', correlationId: 'corr-2' },
    };

    await rabbitmq.handleValidationMessage(msg, fakeChannel);
    assert.equal(sent[0].data.valid, false);
    assert.equal(acked.length, 1);
  });
});

describe('HTTP API Endpoints', () => {
  beforeEach(() => {
    mock.restoreAll();
    mock.method(authRedis, 'get', async () => null);
  });

  after(async () => {
    await Promise.allSettled([redis.quit(), authRedis.quit(), db.pool.end()]);
  });

  it('GET /health returns 200 when postgres, redis, and rabbitmq are up', async () => {
    mock.method(db.pool, 'query', async () => ({ rows: [{ '?column?': 1 }] }));
    mock.method(redis, 'ping', async () => 'PONG');
    mock.method(rabbitmq, 'isConnected', () => true);

    const res = await requestApp('GET', '/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.checks.rabbitmq, 'up');
  });

  it('POST /api-keys returns 401 without JWT', async () => {
    const res = await requestApp('POST', '/api-keys', {
      body: { subscriptionId: SUBSCRIPTION_ID, apiId: API_ID, name: 'Test' },
    });
    assert.equal(res.status, 401);
  });

  it('POST /api-keys returns 403 when non-admin tries to issue for another consumer', async () => {
    const token = signTestJwt({ userId: CONSUMER_ID });
    const res = await requestApp('POST', '/api-keys', {
      headers: { Authorization: `Bearer ${token}` },
      body: { consumerId: OTHER_USER_ID, subscriptionId: SUBSCRIPTION_ID, apiId: API_ID, name: 'Test' },
    });
    assert.equal(res.status, 403);
  });

  it('POST /api-keys creates key and returns 201 with plaintext apiKey once', async () => {
    const token = signTestJwt({ userId: CONSUMER_ID });
    mock.method(ApiKey, 'create', async (data) => ({
      id: KEY_ID,
      consumer_id: data.consumerId,
      subscription_id: data.subscriptionId,
      api_id: data.apiId,
      key_prefix: data.keyPrefix,
      name: data.name,
      status: 'active',
      expires_at: null,
      created_at: '2026-01-01T00:00:00.000Z',
    }));
    mock.method(redis, 'set', async () => 'OK');
    mock.method(redis, 'del', async () => 1);

    const res = await requestApp('POST', '/api-keys', {
      headers: { Authorization: `Bearer ${token}` },
      body: { subscriptionId: SUBSCRIPTION_ID, apiId: API_ID, name: 'CLI Key' },
    });
    assert.equal(res.status, 201);
    assert.match(res.body.apiKey, /^ac_live_/);
    assert.equal(res.body.keyPrefix.length, 12);
    assert.equal(res.body.consumerId, CONSUMER_ID);
  });

  it('GET /api-keys/consumer/:consumerId enforces ownership and returns keys', async () => {
    const token = signTestJwt({ userId: CONSUMER_ID });
    mock.method(redis, 'get', async () => null);
    mock.method(ApiKey, 'findByConsumer', async () => [
      { id: KEY_ID, key_prefix: 'ac_live_1234', name: 'CLI Key', status: 'active' },
    ]);
    mock.method(redis, 'set', async () => 'OK');

    const forbidden = await requestApp('GET', `/api-keys/consumer/${OTHER_USER_ID}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(forbidden.status, 403);

    const ok = await requestApp('GET', `/api-keys/consumer/${CONSUMER_ID}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.apiKeys.length, 1);
  });

  it('DELETE /api-keys/:id revokes key for owner or admin', async () => {
    const adminToken = signTestJwt({ userId: ADMIN_ID, roles: ['admin'] });
    mock.method(ApiKey, 'findById', async () => ({
      id: KEY_ID,
      consumer_id: CONSUMER_ID,
      status: 'active',
    }));
    mock.method(ApiKey, 'revoke', async () => ({
      id: KEY_ID,
      consumer_id: CONSUMER_ID,
      key_prefix: 'ac_live_1234',
      key_hash: 'e'.repeat(64),
      status: 'revoked',
      revoked_at: '2026-01-02T00:00:00.000Z',
      revoked_reason: 'admin_revoked',
    }));
    mock.method(redis, 'del', async () => 4);

    const res = await requestApp('DELETE', `/api-keys/${KEY_ID}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { reason: 'admin_revoked' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.apiKey.status, 'revoked');
  });

  it('GET /api-keys/:id/usage returns usage logs for key owner', async () => {
    const token = signTestJwt({ userId: CONSUMER_ID });
    mock.method(ApiKey, 'findById', async () => ({
      id: KEY_ID,
      consumer_id: CONSUMER_ID,
      status: 'active',
    }));
    mock.method(KeyUsageLog, 'findByKey', async () => [
      { id: '77777777-7777-7777-7777-777777777777', endpoint: '/weather/v1/forecast', method: 'GET', status_code: 200 },
    ]);

    const res = await requestApp('GET', `/api-keys/${KEY_ID}/usage`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.logs.length, 1);
  });

  it('POST /api/v1/internal/subscriptions/:subscriptionId/revoke revokes subscription keys', async () => {
    mock.method(ApiKey, 'revokeBySubscriptionReturning', async () => [
      { id: KEY_ID, consumer_id: CONSUMER_ID, key_prefix: 'ac_live_1234', key_hash: 'f'.repeat(64) },
    ]);
    mock.method(redis, 'del', async () => 4);

    const res = await requestApp('POST', `/api/v1/internal/subscriptions/${SUBSCRIPTION_ID}/revoke`, {
      body: { reason: 'subscription_cancelled' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.revokedCount, 1);
  });
});
