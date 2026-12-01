'use strict';

const fs = require('fs');
const config = require('../config/env');
const { GatewayClient } = require('../clients/gatewayClient');
const { buildEcosystemBlueprint } = require('../data/ecosystemBlueprint');
const { simulateDevelopers } = require('../simulators/developerSimulator');
const { simulateConsumers } = require('../simulators/consumerSimulator');

async function runSeed() {
  const client = new GatewayClient(config.gatewayUrl);
  const blueprint = buildEcosystemBlueprint(config.mockProviderUrl);

  console.log(`[ecosystem-simulator] Seeding against gateway: ${config.gatewayUrl}`);
  console.log(`[ecosystem-simulator] Mock provider upstream: ${config.mockProviderUrl}`);

  const { developers, publishedApis } = await simulateDevelopers(client, blueprint);
  console.log(
    `[ecosystem-simulator] Provisioned ${developers.length} developers and ${publishedApis.length} published APIs.`
  );

  const { consumers, usageResults } = await simulateConsumers(client, blueprint, publishedApis);
  console.log(
    `[ecosystem-simulator] Provisioned ${consumers.length} consumers and executed ${usageResults.length} gateway calls.`
  );

  const failedCalls = usageResults.filter((r) => !r.ok);
  if (failedCalls.length > 0) {
    console.warn('[ecosystem-simulator] Some sample gateway calls returned non-2xx:', failedCalls);
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    gatewayUrl: config.gatewayUrl,
    mockProviderUrl: config.mockProviderUrl,
    developers: developers.map((d) => ({ key: d.key, userId: d.userId, email: d.email, apiSlugs: d.apiSlugs })),
    apis: publishedApis.map((a) => ({ id: a.id, slug: a.slug, name: a.name, version: a.version })),
    consumers: consumers.map((c) => ({
      key: c.key,
      userId: c.userId,
      email: c.email,
      credentials: c.credentials,
    })),
    usageSummary: {
      totalCalls: usageResults.length,
      succeeded: usageResults.length - failedCalls.length,
      failed: failedCalls.length,
    },
  };

  fs.writeFileSync(config.manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`[ecosystem-simulator] Wrote seed manifest to ${config.manifestPath}`);

  return manifest;
}

if (require.main === module) {
  runSeed().catch((err) => {
    console.error('[ecosystem-simulator] Seed failed:', err);
    process.exit(1);
  });
}

module.exports = { runSeed };
