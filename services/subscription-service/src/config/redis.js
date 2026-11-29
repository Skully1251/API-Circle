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
  keyPrefix: 'sub:',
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
  /** Quick lookup: does this consumer have an active sub for this API? */
  consumerApi: (consumerId, apiId) => `consumer:${consumerId}:api:${apiId}`,
  CONSUMER_API_TTL: 300, // 5 minutes

  /** Cached subscription + plan limits by subscriptionId */
  subscription: (subscriptionId) => `subscription:${subscriptionId}`,
  SUBSCRIPTION_TTL: 300, // 5 minutes

  plan: (planId) => `plan:${planId}`,
  PLAN_TTL: 600, // 10 minutes

  apiPlans: (apiId) => `api:${apiId}:plans`,
  API_PLANS_TTL: 300, // 5 minutes

  /** Atomic monthly call counter for gateway quota enforcement (sub:quota:{subscriptionId}) */
  quota: (subscriptionId) => `quota:${subscriptionId}`,
  QUOTA_TTL: 35 * 24 * 60 * 60, // 35 days (matches AGENT.md)

  /** Rate limit sliding windows */
  rateSec: (subscriptionId) => `rate:${subscriptionId}:sec`,
  rateMin: (subscriptionId) => `rate:${subscriptionId}:min`,

  /** Daily request counter */
  daily: (subscriptionId, date) => `daily:${subscriptionId}:${date}`,
  DAILY_TTL: 90000, // 25 hours

  /** Cross-service auth blacklist key (used with authRedis) */
  authBlacklist: (tokenHash) => `blacklist:${tokenHash}`,
};

module.exports = { redis, authRedis, KEYS };
