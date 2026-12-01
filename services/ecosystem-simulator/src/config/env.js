'use strict';

const path = require('path');

module.exports = {
  gatewayUrl: (process.env.GATEWAY_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  mockProviderUrl: (process.env.MOCK_PROVIDER_URL || 'http://mock-provider-service:3010').replace(/\/+$/, ''),
  mockProviderSecret: process.env.MOCK_PROVIDER_SECRET || 'mock-provider-secret-key',
  defaultPassword: process.env.SIM_USER_PASSWORD || 'SimPassw0rd!2026',
  manifestPath: process.env.SIM_MANIFEST_PATH || path.join(__dirname, '..', '..', 'seed-manifest.json'),
};
