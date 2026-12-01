'use strict';

function parseBrokers(raw) {
  return String(raw || 'localhost:9092')
    .split(',')
    .map((b) => b.trim())
    .filter(Boolean);
}

module.exports = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  kafka: {
    brokers: parseBrokers(process.env.KAFKA_BROKERS),
    clientId: process.env.KAFKA_CLIENT_ID || 'api-gateway',
    usageTopic: process.env.KAFKA_USAGE_TOPIC || 'api.usage.events',
  },
  services: {
    auth: process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
    user: process.env.USER_SERVICE_URL || 'http://localhost:3002',
    admin: process.env.ADMIN_SERVICE_URL || 'http://localhost:3003',
    catalog: process.env.API_CATALOG_SERVICE_URL || 'http://localhost:3004',
    analytics: process.env.ANALYTICS_SERVICE_URL || 'http://localhost:3005',
    notification: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3006',
    subscription: process.env.SUBSCRIPTION_SERVICE_URL || 'http://localhost:3007',
    apiKey: process.env.API_KEY_SERVICE_URL || 'http://localhost:3008',
  },
  defaults: {
    rateLimitPerSecond: Number(process.env.DEFAULT_RATE_LIMIT_PER_SECOND || 10),
    rateLimitBurst: Number(process.env.DEFAULT_RATE_LIMIT_BURST || 20),
    upstreamTimeoutMs: Number(process.env.UPSTREAM_TIMEOUT_MS || 30000),
  },
};
