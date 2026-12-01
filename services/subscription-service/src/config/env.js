'use strict';

module.exports = {
  port: Number(process.env.PORT || 3007),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  rabbitmqUrl: process.env.RABBITMQ_URL || '',
  apiCatalogServiceUrl:
    process.env.API_CATALOG_SERVICE_URL ??
    (process.env.NODE_ENV === 'test' ? '' : 'http://api-catalog-service:3004'),
  apiKeyServiceUrl:
    process.env.API_KEY_SERVICE_URL ??
    (process.env.NODE_ENV === 'test' ? '' : 'http://api-key-service:3008'),
  jwt: {
    secret: process.env.JWT_SECRET || 'dev-jwt-secret-change-in-production',
    issuer: process.env.JWT_ISSUER || 'api-circle-auth',
  },
};
