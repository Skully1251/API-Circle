'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { buildEcosystemBlueprint } = require('../../src/data/ecosystemBlueprint');
const { GatewayClient } = require('../../src/clients/gatewayClient');

describe('ecosystem-simulator unit tests', () => {
  it('builds a valid blueprint covering Weather, Finance, AI, Utilities, and Geo', () => {
    const bp = buildEcosystemBlueprint('http://mock-provider-service:3010');
    assert.ok(bp.developers.length >= 3);
    assert.ok(bp.consumers.length >= 3);

    const allSlugs = bp.developers.flatMap((d) => d.apis.map((a) => a.slug));
    for (const expected of ['sim-weather', 'sim-finance', 'sim-ai', 'sim-utilities', 'sim-geo']) {
      assert.ok(allSlugs.includes(expected), `Missing API ${expected}`);
    }

    for (const dev of bp.developers) {
      for (const api of dev.apis) {
        assert.ok(api.endpoints.length > 0);
        assert.ok(api.plans.length > 0);
        assert.ok(api.sampleCalls.length > 0);
      }
    }
  });

  it('GatewayClient normalizes trailing slashes on baseUrl', () => {
    const client = new GatewayClient('http://localhost:3000///');
    assert.equal(client.baseUrl, 'http://localhost:3000');
  });
});
