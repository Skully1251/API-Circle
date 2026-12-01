'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../../src/config/env');
const { GatewayClient } = require('../../src/clients/gatewayClient');
const { ensureUserAuthenticated } = require('../../src/simulators/authHelper');

describe('E2E Developer-to-Consumer Lifecycle via API Gateway', () => {
  const client = new GatewayClient(config.gatewayUrl);
  const runId = Date.now();

  it('completes full publish -> discover -> subscribe -> key -> invoke -> rotate -> revoke flow', async () => {
    const devAuth = await ensureUserAuthenticated(client, {
      email: `e2e.dev.${runId}@apicircle.sim`,
      role: 'provider',
    });
    const consumerAuth = await ensureUserAuthenticated(client, {
      email: `e2e.consumer.${runId}@apicircle.sim`,
      role: 'consumer',
    });

    const slug = `e2e-weather-${runId}`;
    const apiRes = await client.request('/api/v1/apis', {
      method: 'POST',
      token: devAuth.accessToken,
      body: {
        name: `E2E Weather ${runId}`,
        slug,
        short_description: 'E2E simulated weather API',
        visibility: 'public',
        status: 'published',
      },
    });
    assert.equal(apiRes.status, 201);
    const apiId = apiRes.data.id;

    const verRes = await client.request(`/api/v1/apis/${apiId}/versions`, {
      method: 'POST',
      token: devAuth.accessToken,
      body: {
        version: 'v1',
        base_url: `${config.mockProviderUrl}/weather`,
        is_default: true,
        status: 'active',
      },
    });
    assert.equal(verRes.status, 201);

    const epRes = await client.request(`/api/v1/apis/${apiId}/endpoints`, {
      method: 'POST',
      token: devAuth.accessToken,
      body: { version_id: verRes.data.id, method: 'GET', path: '/current', summary: 'Current weather' },
    });
    assert.equal(epRes.status, 201);

    const planRes = await client.request(`/api/v1/apis/${apiId}/plans`, {
      method: 'POST',
      token: devAuth.accessToken,
      body: {
        name: 'E2E Free',
        slug: 'e2e-free',
        priceMonthly: 0,
        rateLimitPerSecond: 10,
        requestLimitMonthly: 1000,
      },
    });
    assert.equal(planRes.status, 201);
    const planId = planRes.data.plan.id;

    // Provider self-subscribe must be blocked
    const selfSubRes = await client.request('/api/v1/subscriptions', {
      method: 'POST',
      token: devAuth.accessToken,
      body: { consumerId: devAuth.user.id, planId, apiId },
    });
    assert.equal(selfSubRes.status, 403);

    // Consumer discovers API
    const listRes = await client.request(`/api/v1/apis?search=${slug}`);
    assert.equal(listRes.status, 200);
    assert.ok(listRes.data.items.some((a) => a.slug === slug));

    // Consumer subscribes
    const subRes = await client.request('/api/v1/subscriptions', {
      method: 'POST',
      token: consumerAuth.accessToken,
      body: { consumerId: consumerAuth.user.id, planId, apiId },
    });
    assert.equal(subRes.status, 201);
    const subscriptionId = subRes.data.subscription.id;

    // Consumer issues API key
    const keyRes = await client.request('/api/v1/api-keys', {
      method: 'POST',
      token: consumerAuth.accessToken,
      body: { subscriptionId, apiId, name: 'e2e-key' },
    });
    assert.equal(keyRes.status, 201);
    const firstKey = keyRes.data.apiKey;
    const keyId = keyRes.data.id;

    // Consumer invokes Data Plane through API Gateway
    const callRes = await client.request(`/${slug}/v1/current?city=Tokyo`, {
      method: 'GET',
      apiKey: firstKey,
    });
    assert.equal(callRes.status, 200);
    assert.equal(callRes.data.city, 'Tokyo');
    assert.ok(callRes.headers['x-ratelimit-limit']);

    // Rotate key -> old key rejected, new key works
    const rotRes = await client.request(`/api/v1/api-keys/${keyId}/rotate`, {
      method: 'POST',
      token: consumerAuth.accessToken,
    });
    assert.equal(rotRes.status, 201);
    const rotatedKey = rotRes.data.apiKey;
    const rotatedKeyId = rotRes.data.id;

    const oldKeyCall = await client.request(`/${slug}/v1/current`, { apiKey: firstKey });
    assert.equal(oldKeyCall.status, 401);

    const newKeyCall = await client.request(`/${slug}/v1/current`, { apiKey: rotatedKey });
    assert.equal(newKeyCall.status, 200);

    // Revoke rotated key -> rejected
    const revRes = await client.request(`/api/v1/api-keys/${rotatedKeyId}`, {
      method: 'DELETE',
      token: consumerAuth.accessToken,
    });
    assert.equal(revRes.status, 200);

    const revokedCall = await client.request(`/${slug}/v1/current`, { apiKey: rotatedKey });
    assert.equal(revokedCall.status, 401);
  });
});
