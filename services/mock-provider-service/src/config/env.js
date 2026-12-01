'use strict';

module.exports = {
  port: Number(process.env.PORT || 3010),
  nodeEnv: process.env.NODE_ENV || 'development',
  expectedProviderSecret: process.env.MOCK_PROVIDER_SECRET || 'mock-provider-secret-key',
};
