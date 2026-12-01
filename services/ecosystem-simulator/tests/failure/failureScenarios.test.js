'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../../src/config/env');
const { GatewayClient } = require('../../src/clients/gatewayClient');
const { ensureUserAuthenticated } = require('../../src/simulators/authHelper');

describe('Failure Simulation Suite via API Gateway', () => {
  const client = new GatewayClient(config.gatewayUrl);
  const runId = Date.now();

  let slug;
  let otherSlug;
  let apiId;
  let consumerAuth;
  let subscriptionId;
  let validApiKey;

  before(async () => {
    const devAuth = await ensureUserAuthenticated(client, {
      email: `fail.dev.${runId}@apicircle.sim`,
      role: 'provider',
    });
    consumerAuth = await ensureUserAuthenticated(client, {
      email: `fail.consumer.${runId}@apicircle.sim`,
      role: 'consumer',
    });

    slug = `fail-sim-${runId}`;
    otherSlug = `fail-other-${runId}`;

    // Primary API with tight rate limit (2 req/s) for rate-limit violation testing
    const apiRes = await client.request('/api/v1/apis', {
      method: 'POST',
      token: devAuth.accessToken,
      body: { name: `Failure Sim ${runId}`, slug, visibility: 'public', status: 'published' },
    });
    apiId = apiRes.data.id;

    await client.request(`/api/v1/apis/${apiId}/versions`, {
      method: 'POST',
      token: devAuth.accessToken,
      body: { version: 'v1', base_url: `${config.mockProviderUrl}/utilities`, is_default: true, status: 'active' },
    });

    const planRes = await client.request(`/api/v1/apis/${apiId}/plans`, {
      method: 'POST',
      token: devAuth.accessToken,
      body: { name: 'Tight', slug: 'tight', priceMonthly: 0, rateLimitPerSecond: 2, requestLimitMonthly: 500 },
    });

    // Secondary API to test API_MISMATCH (key for API A used on API B)
    const otherRes = await client.request('/api/v1/apis', {
      method: 'POST',
      token: devAuth.accessToken,
      body: { name: `Other Sim ${runId}`, slug: otherSlug, visibility: 'public', status: 'published' },
    });
    await client.request(`/api/v1/apis/${otherRes.data.id}/versions`, {
      method: 'POST',
      token: devAuth.accessToken,
      body: { version: 'v1', base_url: `${config.mockProviderUrl}/weather`, is_default: true, status: 'active' },
    });

    const subRes = await client.request('/api/v1/subscriptions', {
      method: 'POST',
      token: consumerAuth.accessToken,
      body: { consumerId: consumerAuth.user.id, planId: planRes.data.plan.id, apiId },
    });
    subscriptionId = subRes.data.subscription.id;

    const keyRes = await client.request('/api/v1/api-keys', {
      method: 'POST',
      token: consumerAuth.accessToken,
      body: { subscriptionId, apiId, name: 'failure-test-key' },
    });
    validApiKey = keyRes.data.apiKey;
  });

  after(async () => {
    await fetch(`${config.mockProviderUrl}/admin/chaos/reset`, { method: 'POST' }).catch(() => {});
  });

  it('rejects missing and invalid API keys with 401', async () => {
    const missing = await client.request(`/${slug}/v1/uuid`, { method: 'POST', body: { count: 1 } });
    assert.equal(missing.status, 401);

    const invalid = await client.request(`/${slug}/v1/uuid`, {
      method: 'POST',
      apiKey: 'ac_live_deadbeef0000_invalidsecretvalue',
      body: { count: 1 },
    });
    assert.equal(invalid.status, 401);
  });

  it('rejects API key used against a different API with 403 API_MISMATCH', async () => {
    const mismatch = await client.request(`/${otherSlug}/v1/current`, {
      method: 'GET',
      apiKey: validApiKey,
    });
    assert.equal(mismatch.status, 403);
  });

  it('enforces rate-limit violations with 429 Too Many Requests and Retry-After', async () => {
    const burst = await Promise.all(
      Array.from({ length: 10 }, () =>
        client.request(`/${slug}/v1/uuid`, {
          method: 'POST',
          apiKey: validApiKey,
          body: { count: 1 },
        })
      )
    );
    const rateLimited = burst.filter((r) => r.status === 429);
    assert.ok(rateLimited.length > 0, 'Expected at least one 429 Too Many Requests response');
    assert.ok(rateLimited[0].headers['retry-after']);
  });

  it('handles unavailable upstream provider gracefully (503/502)', async () => {
    // Wait briefly for token bucket to replenish
    await new Promise((r) => setTimeout(r, 1200));

    await fetch(`${config.mockProviderUrl}/admin/chaos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unavailable: true }),
    });

    const res = await client.request(`/${slug}/v1/uuid`, {
      method: 'POST',
      apiKey: validApiKey,
      body: { count: 1 },
    });
    assert.ok(res.status === 502 || res.status === 503, `Expected 502/503, got ${res.status}`);

    await fetch(`${config.mockProviderUrl}/admin/chaos/reset`, { method: 'POST' });
  });

  it('rejects requests after subscription is cancelled', async () => {
    await new Promise((r) => setTimeout(r, 1200));

    const cancelRes = await client.request(`/api/v1/subscriptions/${subscriptionId}/cancel`, {
      method: 'POST',
      token: consumerAuth.accessToken,
    });
    assert.equal(cancelRes.status, 200);

    // Wait briefly or verify cancelled subscription is rejected
    const afterCancel = await client.request(`/${slug}/v1/uuid`, {
      method: 'POST',
      apiKey: validApiKey,
      body: { count: 1 },
    });
    assert.ok(
      afterCancel.status === 401 || afterCancel.status === 403,
      `Expected 401/403 after cancellation, got ${afterCancel.status}`
    );
  });
});
