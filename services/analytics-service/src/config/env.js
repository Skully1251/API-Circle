'use strict';

function parseBrokers(raw) {
  return String(raw || 'localhost:9092')
    .split(',')
    .map((b) => b.trim())
    .filter(Boolean);
}

module.exports = {
  port: Number(process.env.PORT || 3005),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  kafka: {
    brokers: parseBrokers(process.env.KAFKA_BROKERS),
    clientId: process.env.KAFKA_CLIENT_ID || 'analytics-service',
    groupId: process.env.KAFKA_GROUP_ID || 'analytics-service-group',
    usageTopic: process.env.KAFKA_USAGE_TOPIC || 'api.usage.events',
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'dev-jwt-secret-change-in-production',
    issuer: process.env.JWT_ISSUER || 'api-circle-auth',
  },
};
