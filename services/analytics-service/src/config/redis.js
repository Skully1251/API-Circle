'use strict';

const Redis = require('ioredis');
const config = require('./env');

const isTest = config.nodeEnv === 'test';

const baseOptions = {
  maxRetriesPerRequest: 3,
  lazyConnect: isTest,
  retryStrategy(times) {
    if (isTest) return null;
    return Math.min(times * 200, 5000);
  },
};

const redis = new Redis(config.redisUrl, {
  ...baseOptions,
  keyPrefix: 'analytics:',
});

redis.on('error', (err) => {
  if (!isTest) {
    console.error('Redis connection error:', err.message);
  }
});

// Separate client for reading cross-service auth blacklist keys (auth:blacklist:{hash})
const authRedis = new Redis(config.redisUrl, {
  ...baseOptions,
  keyPrefix: 'auth:',
});

authRedis.on('error', (err) => {
  if (!isTest) {
    console.error('Auth Redis connection error:', err.message);
  }
});

const KEYS = {
  /** Cached aggregated usage for an API */
  apiUsage: (apiId, windowKey, granularity) => `api:${apiId}:usage:${windowKey}:${granularity}`,
  USAGE_CACHE_TTL: 60, // 60 seconds

  /** Cached endpoint breakdown for an API */
  apiEndpoints: (apiId, windowKey) => `api:${apiId}:endpoints:${windowKey}`,

  /** Cached consumer usage breakdown */
  consumerUsage: (consumerId, windowKey, granularity) => `consumer:${consumerId}:usage:${windowKey}:${granularity}`,

  /** Cached platform-wide overview */
  overview: (windowKey) => `overview:${windowKey}`,

  /** Real-time rolling counters updated on Kafka batch ingestion */
  realtimeApiRequests: (apiId) => `realtime:api:${apiId}:requests`,
  realtimeApiErrors: (apiId) => `realtime:api:${apiId}:errors`,
  realtimeConsumerRequests: (consumerId) => `realtime:consumer:${consumerId}:requests`,
  REALTIME_TTL: 86400, // 24 hours

  /** Cross-service auth blacklist key (used with authRedis) */
  authBlacklist: (tokenHash) => `blacklist:${tokenHash}`,
};

module.exports = { redis, authRedis, KEYS };
