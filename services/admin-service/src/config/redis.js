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
  keyPrefix: 'admin:',
});

redis.on('error', (err) => {
  if (!isTest) {
    console.error('Redis connection error:', err.message);
  }
});

// Separate client for checking auth:blacklist:{tokenHash}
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
  platformSettings: () => 'settings:all',
  PLATFORM_SETTINGS_TTL: 300, // 5 minutes

  platformOverview: () => 'overview:stats',
  PLATFORM_OVERVIEW_TTL: 60, // 1 minute

  authBlacklist: (tokenHash) => `blacklist:${tokenHash}`,
};

module.exports = { redis, authRedis, KEYS };
