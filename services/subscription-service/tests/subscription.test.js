'use strict';

process.env.NODE_ENV = 'test';
const { describe, it, beforeEach, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const config = require('../src/config/env');
const { pool } = require('../src/config/db');
const { redis, authRedis } = require('../src/config/redis');
const rabbitmq = require('../src/utils/rabbitmq');

const Plan = require('../src/models/Plan');
const ConsumerSubscription = require('../src/models/ConsumerSubscription');
const UsageQuota = require('../src/models/UsageQuota');
const SubscriptionHistory = require('../src/models/SubscriptionHistory');

const planService = require('../src/services/planService');
const subscriptionService = require('../src/services/subscriptionService');
const quotaService = require('../src/services/quotaService');
const app = require('../src/app');

const CONSUMER_ID = '11111111-1111-1111-1111-111111111111';
const OTHER_USER_ID = '22222222-2222-2222-2222-222222222222';
const PROVIDER_ID = '33333333-3333-3333-3333-333333333333';
const ADMIN_ID = '99999999-9999-9999-9999-999999999999';
const API_ID = '44444444-4444-4444-4444-444444444444';
const FREE_PLAN_ID = '55555555-5555-5555-5555-555555555551';
const PRO_PLAN_ID = '55555555-5555-5555-5555-555555555552';
const SUB_ID = '66666666-6666-6666-6666-666666666666';

const FREE_PLAN = {
  id: FREE_PLAN_ID,
  api_id: API_ID,
  name: 'Free',
  slug: 'free',
  description: 'Starter free tier',
  price_monthly: '0.00',
  price_yearly: null,
  currency: 'USD',
  request_limit_daily: 100,
  request_limit_monthly: 1000,
  rate_limit_per_second: 1,
  rate_limit_per_minute: 30,
  is_active: true,
  is_featured: false,
  sort_order: 0,
  features: ['100 requests/day'],
};

const PRO_PLAN = {
  id: PRO_PLAN_ID,
  api_id: API_ID,
  name: 'Pro',
  slug: 'pro',
  description: 'Production tier',
  price_monthly: '49.99',
  price_yearly: '499.99',
  currency: 'USD',
  request_limit_daily: 50000,
  request_limit_monthly: 500000,
  rate_limit_per_second: 50,
  rate_limit_per_minute: 1000,
  is_active: true,
  is_featured: true,
  sort_order: 2,
  features: ['500,000 requests/month'],
};

function signTestJwt({ userId = CONSUMER_ID, email = 'consumer@apicircle.com', roles = ['consumer'] } = {}) {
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

describe('Health endpoint', () => {
  beforeEach(() => {
    mock.restoreAll();
  });

  it('returns 200 when postgres and redis are up', async () => {
    mock.method(pool, 'query', async () => ({ rows: [{ '?column?': 1 }] }));
    mock.method(redis, 'ping', async () => 'PONG');

    const res = await requestApp('GET', '/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.service, 'subscription-service');
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.checks.postgres, 'up');
    assert.equal(res.body.checks.redis, 'up');
  });

  it('returns 503 when postgres is down', async () => {
    mock.method(pool, 'query', async () => {
      throw new Error('pg down');
    });
    mock.method(redis, 'ping', async () => 'PONG');

    const res = await requestApp('GET', '/health');
    assert.equal(res.status, 503);
    assert.equal(res.body.status, 'degraded');
    assert.equal(res.body.checks.postgres, 'down');
  });
});

describe('Plan management endpoints & caching', () => {
  beforeEach(() => {
    mock.restoreAll();
    mock.method(authRedis, 'get', async () => null);
  });

  it('lists API plans and caches them in Redis', async () => {
    mock.method(redis, 'get', async () => null);
    const setSpy = mock.method(redis, 'set', async () => 'OK');
    mock.method(Plan, 'findByApi', async () => [FREE_PLAN, PRO_PLAN]);

    const res = await requestApp('GET', `/api/v1/apis/${API_ID}/plans`);
    assert.equal(res.status, 200);
    assert.equal(res.body.plans.length, 2);
    assert.equal(res.body.plans[0].slug, 'free');
    assert.equal(setSpy.mock.callCount(), 1);
  });

  it('allows provider to create a plan and invalidates API plans cache', async () => {
    mock.method(Plan, 'create', async (data) => ({
      id: PRO_PLAN_ID,
      api_id: data.apiId,
      name: data.name,
      slug: data.slug,
      price_monthly: data.priceMonthly,
      is_active: true,
    }));
    const delSpy = mock.method(redis, 'del', async () => 1);
    const setSpy = mock.method(redis, 'set', async () => 'OK');

    const token = signTestJwt({ userId: PROVIDER_ID, roles: ['provider'] });
    const res = await requestApp('POST', `/api/v1/apis/${API_ID}/plans`, {
      headers: { Authorization: `Bearer ${token}` },
      body: {
        name: 'Pro',
        slug: 'pro',
        priceMonthly: 49.99,
        requestLimitDaily: 50000,
        requestLimitMonthly: 500000,
        rateLimitPerSecond: 50,
        rateLimitPerMinute: 1000,
        features: ['500,000 requests/month'],
      },
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.plan.slug, 'pro');
    assert.equal(delSpy.mock.callCount(), 1);
    assert.equal(setSpy.mock.callCount(), 1);
  });

  it('rejects plan creation from a consumer role with 403', async () => {
    const token = signTestJwt({ userId: CONSUMER_ID, roles: ['consumer'] });
    const res = await requestApp('POST', `/api/v1/apis/${API_ID}/plans`, {
      headers: { Authorization: `Bearer ${token}` },
      body: { name: 'Pro', slug: 'pro' },
    });

    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'FORBIDDEN');
  });

  it('updates and soft-deletes a plan as provider', async () => {
    mock.method(Plan, 'update', async (id, fields) => ({
      ...PRO_PLAN,
      id,
      ...fields,
    }));
    mock.method(Plan, 'findById', async () => PRO_PLAN);
    mock.method(Plan, 'softDelete', async () => undefined);
    mock.method(redis, 'del', async () => 1);

    const token = signTestJwt({ userId: PROVIDER_ID, roles: ['provider'] });
    const updateRes = await requestApp('PUT', `/api/v1/plans/${PRO_PLAN_ID}`, {
      headers: { Authorization: `Bearer ${token}` },
      body: { priceMonthly: 59.99 },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.plan.price_monthly, 59.99);

    const deleteRes = await requestApp('DELETE', `/api/v1/plans/${PRO_PLAN_ID}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(deleteRes.status, 200);
    assert.equal(deleteRes.body.deleted, true);
  });
});

describe('Dummy subscription lifecycle (no payment)', () => {
  beforeEach(() => {
    mock.restoreAll();
    mock.method(authRedis, 'get', async () => null);
  });

  it('subscribes consumer to Pro plan without payment, initializes quota, and syncs Redis', async () => {
    mock.method(Plan, 'findById', async () => PRO_PLAN);
    mock.method(ConsumerSubscription, 'findActiveByConsumerAndApi', async () => null);
    mock.method(ConsumerSubscription, 'findByConsumerAndPlan', async () => null);
    mock.method(ConsumerSubscription, 'create', async (data) => ({
      id: SUB_ID,
      consumer_id: data.consumerId,
      plan_id: data.planId,
      api_id: data.apiId,
      status: 'active',
      billing_cycle: data.billingCycle,
      current_period_start: data.periodStart.toISOString(),
      current_period_end: data.periodEnd.toISOString(),
    }));
    mock.method(UsageQuota, 'createOrGet', async (data) => ({
      subscription_id: data.subscriptionId,
      request_count: 0,
      daily_request_count: 0,
    }));
    const historySpy = mock.method(SubscriptionHistory, 'record', async (entry) => ({
      id: 'hist-1',
      ...entry,
    }));
    const redisSetSpy = mock.method(redis, 'set', async () => 'OK');

    const token = signTestJwt({ userId: CONSUMER_ID, roles: ['consumer'] });
    const res = await requestApp('POST', '/api/v1/subscriptions', {
      headers: { Authorization: `Bearer ${token}` },
      body: { planId: PRO_PLAN_ID, apiId: API_ID, billingCycle: 'monthly' },
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.subscription.id, SUB_ID);
    assert.equal(res.body.subscription.status, 'active');
    assert.equal(res.body.plan.slug, 'pro');
    assert.equal(historySpy.mock.callCount(), 1);
    assert.equal(historySpy.mock.calls[0].arguments[0].eventType, 'created');
    assert.equal(redisSetSpy.mock.callCount(), 3); // subscription, consumerApi, quota NX
  });

  it('returns 409 when consumer already has an active subscription for the API', async () => {
    mock.method(Plan, 'findById', async () => FREE_PLAN);
    mock.method(ConsumerSubscription, 'findActiveByConsumerAndApi', async () => ({
      id: SUB_ID,
      consumer_id: CONSUMER_ID,
      plan_id: FREE_PLAN_ID,
      api_id: API_ID,
      status: 'active',
    }));

    const token = signTestJwt({ userId: CONSUMER_ID, roles: ['consumer'] });
    const res = await requestApp('POST', '/api/v1/subscriptions', {
      headers: { Authorization: `Bearer ${token}` },
      body: { planId: FREE_PLAN_ID, apiId: API_ID },
    });

    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'ALREADY_SUBSCRIBED');
  });

  it('upgrades Free plan to Pro plan without payment and records upgraded event', async () => {
    mock.method(ConsumerSubscription, 'findById', async () => ({
      id: SUB_ID,
      consumer_id: CONSUMER_ID,
      plan_id: FREE_PLAN_ID,
      api_id: API_ID,
      status: 'active',
      billing_cycle: 'monthly',
    }));
    mock.method(Plan, 'findById', async (id) => (id === FREE_PLAN_ID ? FREE_PLAN : PRO_PLAN));
    mock.method(ConsumerSubscription, 'updatePlan', async (id, planId) => ({
      id,
      consumer_id: CONSUMER_ID,
      plan_id: planId,
      api_id: API_ID,
      status: 'active',
      billing_cycle: 'monthly',
    }));
    const historySpy = mock.method(SubscriptionHistory, 'record', async (entry) => entry);
    mock.method(redis, 'set', async () => 'OK');

    const token = signTestJwt({ userId: CONSUMER_ID, roles: ['consumer'] });
    const res = await requestApp('PUT', `/api/v1/subscriptions/${SUB_ID}/plan`, {
      headers: { Authorization: `Bearer ${token}` },
      body: { planId: PRO_PLAN_ID },
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.eventType, 'upgraded');
    assert.equal(res.body.plan.slug, 'pro');
    assert.equal(historySpy.mock.calls[0].arguments[0].eventType, 'upgraded');
  });

  it('lists consumer subscriptions and enforces owner/admin access', async () => {
    mock.method(ConsumerSubscription, 'findByConsumer', async () => [
      { id: SUB_ID, consumer_id: CONSUMER_ID, plan_name: 'Pro', status: 'active' },
    ]);

    const otherToken = signTestJwt({ userId: OTHER_USER_ID, roles: ['consumer'] });
    const denied = await requestApp('GET', `/api/v1/subscriptions/consumer/${CONSUMER_ID}`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    });
    assert.equal(denied.status, 403);

    const ownerToken = signTestJwt({ userId: CONSUMER_ID, roles: ['consumer'] });
    const allowed = await requestApp('GET', `/api/v1/subscriptions/consumer/${CONSUMER_ID}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body.subscriptions.length, 1);
  });

  it('pauses, resumes, and cancels a subscription while updating Redis', async () => {
    let currentStatus = 'active';
    mock.method(ConsumerSubscription, 'findById', async () => ({
      id: SUB_ID,
      consumer_id: CONSUMER_ID,
      plan_id: PRO_PLAN_ID,
      api_id: API_ID,
      status: currentStatus,
    }));
    mock.method(ConsumerSubscription, 'updateStatus', async (_id, status) => {
      currentStatus = status;
      return {
        id: SUB_ID,
        consumer_id: CONSUMER_ID,
        plan_id: PRO_PLAN_ID,
        api_id: API_ID,
        status,
      };
    });
    mock.method(Plan, 'findById', async () => PRO_PLAN);
    mock.method(SubscriptionHistory, 'record', async (entry) => entry);
    mock.method(redis, 'set', async () => 'OK');
    const delSpy = mock.method(redis, 'del', async () => 1);

    const token = signTestJwt({ userId: CONSUMER_ID, roles: ['consumer'] });

    const pauseRes = await requestApp('POST', `/api/v1/subscriptions/${SUB_ID}/pause`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.body.subscription.status, 'paused');

    const resumeRes = await requestApp('POST', `/api/v1/subscriptions/${SUB_ID}/resume`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(resumeRes.status, 200);
    assert.equal(resumeRes.body.subscription.status, 'active');

    const cancelRes = await requestApp('POST', `/api/v1/subscriptions/${SUB_ID}/cancel`, {
      headers: { Authorization: `Bearer ${token}` },
      body: { reason: 'Switching APIs' },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.subscription.status, 'cancelled');
    assert.ok(delSpy.mock.callCount() >= 1);
  });
});

describe('Quota tracking, RabbitMQ alerts, and internal verification', () => {
  beforeEach(() => {
    mock.restoreAll();
    mock.method(authRedis, 'get', async () => null);
  });

  it('returns live quota combining DB and Redis counters', async () => {
    mock.method(ConsumerSubscription, 'findById', async () => ({
      id: SUB_ID,
      consumer_id: CONSUMER_ID,
      plan_id: FREE_PLAN_ID,
      api_id: API_ID,
      status: 'active',
      current_period_start: '2026-11-01T00:00:00.000Z',
      current_period_end: '2026-12-01T00:00:00.000Z',
    }));
    mock.method(Plan, 'findById', async () => FREE_PLAN);
    mock.method(UsageQuota, 'getUsage', async () => ({
      request_count: 150,
      daily_request_count: 25,
      last_request_at: '2026-11-29T10:00:00.000Z',
      period_start: '2026-11-01T00:00:00.000Z',
      period_end: '2026-12-01T00:00:00.000Z',
    }));
    mock.method(redis, 'get', async () => '250');

    const token = signTestJwt({ userId: CONSUMER_ID, roles: ['consumer'] });
    const res = await requestApp('GET', `/api/v1/subscriptions/${SUB_ID}/quota`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.monthly.used, 250);
    assert.equal(res.body.monthly.limit, 1000);
    assert.equal(res.body.monthly.remaining, 750);
    assert.equal(res.body.monthly.utilizationPercent, 25);
    assert.equal(res.body.daily.used, 25);
    assert.equal(res.body.daily.limit, 100);
  });

  it('increments quota and triggers 80% alert via RabbitMQ', async () => {
    mock.method(ConsumerSubscription, 'findById', async () => ({
      id: SUB_ID,
      consumer_id: CONSUMER_ID,
      plan_id: FREE_PLAN_ID,
      api_id: API_ID,
      status: 'active',
    }));
    mock.method(UsageQuota, 'incrementRequestCount', async () => ({
      request_count: 800,
      daily_request_count: 50,
    }));
    mock.method(Plan, 'findById', async () => FREE_PLAN);
    mock.method(redis, 'incr', async () => 800);
    mock.method(redis, 'expire', async () => 1);
    const notifSpy = mock.method(rabbitmq, 'publishNotification', async () => true);

    const res = await requestApp('POST', `/api/v1/internal/subscriptions/${SUB_ID}/quota/increment`);
    assert.equal(res.status, 200);
    assert.equal(res.body.monthlyUsed, 800);
    assert.equal(notifSpy.mock.callCount(), 1);
    assert.equal(notifSpy.mock.calls[0].arguments[0].type, 'quota.alert');
    assert.equal(notifSpy.mock.calls[0].arguments[0].threshold, 80);
  });

  it('verifies active subscription via internal endpoint', async () => {
    mock.method(redis, 'get', async () =>
      JSON.stringify({
        subscriptionId: SUB_ID,
        consumerId: CONSUMER_ID,
        apiId: API_ID,
        planId: PRO_PLAN_ID,
        planSlug: 'pro',
        status: 'active',
      })
    );

    const res = await requestApp(
      'GET',
      `/api/v1/internal/subscriptions/verify?consumerId=${CONSUMER_ID}&apiId=${API_ID}`
    );

    assert.equal(res.status, 200);
    assert.equal(res.body.active, true);
    assert.equal(res.body.subscriptionId, SUB_ID);
    assert.equal(res.body.planSlug, 'pro');
  });

  it('returns 400 for invalid UUID parameters and 404 for unknown routes', async () => {
    const token = signTestJwt({ userId: CONSUMER_ID, roles: ['consumer'] });
    const badUuid = await requestApp('GET', '/api/v1/subscriptions/not-a-uuid', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(badUuid.status, 400);
    assert.equal(badUuid.body.code, 'INVALID_UUID');

    const notFound = await requestApp('GET', '/api/v1/does-not-exist');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.body.code, 'NOT_FOUND');
  });
});

after(async () => {
  await Promise.allSettled([
    redis.disconnect(),
    authRedis.disconnect(),
    rabbitmq.closeConnection(),
  ]);
});
