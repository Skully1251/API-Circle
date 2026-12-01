'use strict';

const Redis = require('ioredis');
const config = require('./env');

const isTest = config.nodeEnv === 'test';

const redis = new Redis(config.redisUrl, {
  maxRetriesPerRequest: 3,
  lazyConnect: isTest,
  retryStrategy(times) {
    if (isTest) return null;
    return Math.min(times * 200, 5000);
  },
  // No keyPrefix — the gateway reads keys from multiple namespaces
  // (apikey:, catalog:, ratelimit:, sub:)
});

redis.on('error', (err) => {
  if (!isTest) {
    console.error('Gateway Redis connection error:', err.message);
  }
});

// ─── Key Schema ───
// All keys follow the patterns defined in AGENT.md § 5
const KEYS = {
  // API key metadata cache (written by api-key-service, read by gateway)
  apiKeyHash: (sha256) => `apikey:hash:${sha256}`,
  API_KEY_TTL: 300, // 5 min

  // Provider route cache (written by api-catalog-service routeCacheService)
  route: (slug, version) => `catalog:route:${slug}:${version}`,
  ROUTE_TTL: 600, // 10 min

  // Token Bucket rate limiter state (owned by gateway)
  rateLimitBucket: (subscriptionId) => `ratelimit:tb:${subscriptionId}`,
  RATE_LIMIT_TTL: 60, // 60s

  // Atomic monthly call counter (shared with subscription-service)
  quota: (subscriptionId) => `sub:quota:${subscriptionId}`,
  QUOTA_TTL: 35 * 24 * 60 * 60, // 35 days

  // Subscription metadata cache (written by subscription-service)
  subscription: (subscriptionId) => `sub:subscription:${subscriptionId}`,
};

module.exports = { redis, KEYS };
