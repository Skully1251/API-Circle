'use strict';

module.exports = {
  port: Number(process.env.PORT || 3003),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  rabbitmqUrl: process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
  jwt: {
    secret: process.env.JWT_SECRET || 'dev-jwt-secret-change-in-production',
    issuer: process.env.JWT_ISSUER || 'api-circle-auth',
  },
  services: {
    authUrl: process.env.AUTH_SERVICE_URL || 'http://auth-service:3001',
    userUrl: process.env.USER_SERVICE_URL || 'http://user-service:3002',
    catalogUrl: process.env.API_CATALOG_SERVICE_URL || 'http://api-catalog-service:3004',
    analyticsUrl: process.env.ANALYTICS_SERVICE_URL || 'http://analytics-service:3005',
    subscriptionUrl: process.env.SUBSCRIPTION_SERVICE_URL || 'http://subscription-service:3007',
    apiKeyUrl: process.env.API_KEY_SERVICE_URL || 'http://api-key-service:3008',
  },
  serviceTimeoutMs: Number(process.env.SERVICE_TIMEOUT_MS || 5000),
};
