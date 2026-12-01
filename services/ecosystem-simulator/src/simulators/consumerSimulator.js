'use strict';

const { ensureUserAuthenticated } = require('./authHelper');

async function simulateConsumers(client, blueprint, publishedApis) {
  const apiBySlug = new Map(publishedApis.map((a) => [a.slug, a]));
  const consumers = [];
  const usageResults = [];

  for (const consumerSpec of blueprint.consumers) {
    const auth = await ensureUserAuthenticated(client, {
      email: consumerSpec.email,
      role: 'consumer',
    });

    // Consumer discovers published APIs through gateway
    const discoverRes = await client.request('/api/v1/apis?limit=50');
    if (!discoverRes.ok) {
      throw new Error(`Consumer discovery failed: ${discoverRes.status}`);
    }

    // List existing subscriptions for idempotency
    const existingSubsRes = await client.request(
      `/api/v1/subscriptions/consumer/${auth.user.id}`,
      { token: auth.accessToken }
    );
    const existingSubs = Array.isArray(existingSubsRes.data?.subscriptions)
      ? existingSubsRes.data.subscriptions
      : [];

    const existingKeysRes = await client.request(
      `/api/v1/api-keys/consumer/${auth.user.id}`,
      { token: auth.accessToken }
    );
    const existingKeys = Array.isArray(existingKeysRes.data?.apiKeys)
      ? existingKeysRes.data.apiKeys
      : [];

    const issuedCredentials = [];

    for (const slug of consumerSpec.subscriptions) {
      const api = apiBySlug.get(slug);
      if (!api || !api.plans?.length) continue;

      let subscription = existingSubs.find(
        (s) => s.api_id === api.id && s.status === 'active'
      );

      if (!subscription) {
        const plan = api.plans[0];
        const subRes = await client.request('/api/v1/subscriptions', {
          method: 'POST',
          token: auth.accessToken,
          body: {
            consumerId: auth.user.id,
            planId: plan.id,
            apiId: api.id,
          },
        });
        if (!subRes.ok) {
          throw new Error(
            `Consumer '${consumerSpec.email}' failed to subscribe to '${slug}': ${subRes.status} ${JSON.stringify(subRes.data)}`
          );
        }
        subscription = subRes.data.subscription || subRes.data;
      }

      // Issue a fresh API key if none active for this subscription (or rotate/issue one so plaintext is available for simulation)
      let activeKey = existingKeys.find(
        (k) => k.subscription_id === subscription.id && k.status === 'active'
      );

      let plaintextKey = null;
      if (!activeKey) {
        const keyRes = await client.request('/api/v1/api-keys', {
          method: 'POST',
          token: auth.accessToken,
          body: {
            subscriptionId: subscription.id,
            apiId: api.id,
            name: `${consumerSpec.key}-${slug}-sim`,
          },
        });
        if (!keyRes.ok || !keyRes.data?.apiKey) {
          throw new Error(
            `Failed to issue API key for '${consumerSpec.email}' on '${slug}': ${keyRes.status} ${JSON.stringify(keyRes.data)}`
          );
        }
        plaintextKey = keyRes.data.apiKey;
        activeKey = keyRes.data;
      } else {
        // Rotate existing key on re-seed so we have a fresh plaintext key for live traffic & k6
        const rotRes = await client.request(`/api/v1/api-keys/${activeKey.id}/rotate`, {
          method: 'POST',
          token: auth.accessToken,
        });
        if (rotRes.ok && rotRes.data?.apiKey) {
          plaintextKey = rotRes.data.apiKey;
          activeKey = rotRes.data;
        }
      }

      if (plaintextKey) {
        issuedCredentials.push({
          apiId: api.id,
          slug: api.slug,
          version: api.version,
          subscriptionId: subscription.id,
          apiKey: plaintextKey,
          sampleCalls: api.sampleCalls,
        });

        // Execute real API requests through api-gateway Data Plane
        for (const call of api.sampleCalls) {
          const callRes = await client.request(`/${api.slug}/${api.version}${call.path}`, {
            method: call.method,
            apiKey: plaintextKey,
            body: call.body,
          });
          usageResults.push({
            consumer: consumerSpec.email,
            slug: api.slug,
            method: call.method,
            path: call.path,
            status: callRes.status,
            ok: callRes.ok,
          });
        }
      }
    }

    consumers.push({
      key: consumerSpec.key,
      userId: auth.user.id,
      email: auth.user.email,
      credentials: issuedCredentials,
    });
  }

  return { consumers, usageResults };
}

module.exports = { simulateConsumers };
