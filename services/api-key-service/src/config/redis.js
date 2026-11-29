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
  keyPrefix: 'apikey:',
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
  /** Cached key metadata by hash – the hot path for every API request. */
  hash: (keyHash) => `hash:${keyHash}`,
  HASH_TTL: 300, // 5 minutes

  /** Quick existence check by prefix. */
  exists: (keyPrefix) => `exists:${keyPrefix}`,
  EXISTS_TTL: 600,

  /** All keys belonging to a consumer. */
  consumer: (consumerId) => `consumer:${consumerId}`,
  CONSUMER_TTL: 300,

  /** Key status cache. */
  status: (apiKeyId) => `status:${apiKeyId}`,
  STATUS_TTL: 300,

  /** Rate limit sliding windows per key. */
  rateSec: (apiKeyId) => `rate:${apiKeyId}:sec`,
  rateMin: (apiKeyId) => `rate:${apiKeyId}:min`,

  /** Auth service JWT blacklist key. */
  authBlacklist: (tokenHash) => `blacklist:${tokenHash}`,
};

module.exports = { redis, authRedis, KEYS };
