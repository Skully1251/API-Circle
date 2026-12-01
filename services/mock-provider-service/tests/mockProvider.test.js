'use strict';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../src/app');
const { resetChaosState } = require('../src/middlewares/chaosMiddleware');

describe('mock-provider-service', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    resetChaosState();
  });

  it('serves Weather, Finance, AI, Utilities, and Geo endpoints', async () => {
    const weather = await fetch(`${baseUrl}/weather/current?city=Tokyo`).then((r) => r.json());
    assert.equal(weather.city, 'Tokyo');
    assert.equal(typeof weather.temperatureC, 'number');

    const finance = await fetch(`${baseUrl}/finance/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'USD', to: 'EUR', amount: 100 }),
    }).then((r) => r.json());
    assert.equal(finance.from, 'USD');
    assert.equal(finance.to, 'EUR');
    assert.ok(finance.convertedAmount > 0);

    const ai = await fetch(`${baseUrl}/ai/sentiment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'This gateway is fast and awesome' }),
    }).then((r) => r.json());
    assert.equal(ai.sentiment, 'positive');

    const util = await fetch(`${baseUrl}/utilities/uuid`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count: 2 }),
    }).then((r) => r.json());
    assert.equal(util.uuids.length, 2);

    const geo = await fetch(`${baseUrl}/geo/geocode?address=London`).then((r) => r.json());
    assert.equal(geo.country, 'GB');
  });

  it('supports chaos unavailable simulation and reset', async () => {
    await fetch(`${baseUrl}/admin/chaos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unavailable: true }),
    });

    const failRes = await fetch(`${baseUrl}/weather/current`);
    assert.equal(failRes.status, 503);

    await fetch(`${baseUrl}/admin/chaos/reset`, { method: 'POST' });
    const okRes = await fetch(`${baseUrl}/weather/current`);
    assert.equal(okRes.status, 200);
  });

  it('verifies injected provider credentials when x-require-provider-auth is true', async () => {
    const unauth = await fetch(`${baseUrl}/weather/current`, {
      headers: { 'x-require-provider-auth': 'true' },
    });
    assert.equal(unauth.status, 401);

    const auth = await fetch(`${baseUrl}/weather/current`, {
      headers: {
        'x-require-provider-auth': 'true',
        authorization: 'Bearer mock-provider-secret-key',
      },
    });
    assert.equal(auth.status, 200);
  });
});
