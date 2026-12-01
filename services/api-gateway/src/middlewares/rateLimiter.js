'use strict';

const { redis, KEYS } = require('../config/redis');
const config = require('../config/env');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

// ─── Atomic Token Bucket Lua Script ───
// Evaluated via redis.evalsha() for a single-round-trip rate limit check.
//
// KEYS[1]  = ratelimit:tb:{subscriptionId}
// ARGV[1]  = maxTokens   (bucket capacity / burst size)
// ARGV[2]  = refillRate   (tokens replenished per second)
// ARGV[3]  = now          (current epoch seconds, float)
// ARGV[4]  = requested    (tokens to consume, normally 1)
//
// Returns: { allowed (0|1), remainingTokens, retryAfterMs }
const TOKEN_BUCKET_LUA = `
local key        = KEYS[1]
local maxTokens  = tonumber(ARGV[1])
local refillRate = tonumber(ARGV[2])
local now        = tonumber(ARGV[3])
local requested  = tonumber(ARGV[4])

local bucket      = redis.call('HMGET', key, 'tokens', 'last_updated')
local tokens      = tonumber(bucket[1])
local lastUpdated = tonumber(bucket[2])

-- Initialise bucket on first request
if tokens == nil then
  tokens      = maxTokens
  lastUpdated = now
end

-- Refill tokens based on elapsed time
local elapsed = math.max(0, now - lastUpdated)
tokens = math.min(maxTokens, tokens + elapsed * refillRate)

-- Not enough tokens — reject
if tokens < requested then
  local deficit      = requested - tokens
  local retryAfterMs = math.ceil((deficit / refillRate) * 1000)
  redis.call('HMSET', key, 'tokens', tokens, 'last_updated', now)
  redis.call('EXPIRE', key, 60)
  return {0, math.floor(tokens), retryAfterMs}
end

-- Consume token and persist
tokens = tokens - requested
redis.call('HMSET', key, 'tokens', tokens, 'last_updated', now)
redis.call('EXPIRE', key, 60)
return {1, math.floor(tokens), 0}
`;

let luaSha = null;

/**
 * Pre-loads the Lua script into Redis (SCRIPT LOAD) and caches the SHA.
 */
async function ensureLuaLoaded() {
  if (luaSha) return luaSha;
  try {
    luaSha = await redis.script('LOAD', TOKEN_BUCKET_LUA);
  } catch (err) {
    logger.warn('Failed to load rate-limit Lua script', { errMessage: err.message });
  }
  return luaSha;
}

/**
 * Step 8: Distributed Token Bucket rate limiter.
 * Executes the atomic Lua script against ratelimit:tb:{subscriptionId}.
 * If exhausted → 429 Too Many Requests + Retry-After header.
 */
async function rateLimiter(req, res, next) {
  const { keyMetadata } = req;
  if (!keyMetadata || !keyMetadata.subscriptionId) {
    return next();
  }

  const subscriptionId = keyMetadata.subscriptionId;

  // Resolve per-plan rate limits from subscription cache, or fall back to defaults
  let maxTokens = config.defaults.rateLimitBurst;
  let refillRate = config.defaults.rateLimitPerSecond;

  try {
    const subData = await redis.get(KEYS.subscription(subscriptionId));
    if (subData) {
      const sub = JSON.parse(subData);
      if (sub.rateLimitPerSecond) {
        refillRate = Number(sub.rateLimitPerSecond);
        maxTokens = refillRate * 2; // burst capacity = 2× sustained rate
      }
    }
  } catch (err) {
    logger.warn('Failed to read subscription rate limit from Redis', {
      errMessage: err.message,
    });
  }

  const bucketKey = KEYS.rateLimitBucket(subscriptionId);
  const now = Date.now() / 1000; // epoch seconds (float)

  try {
    await ensureLuaLoaded();

    let result;
    if (luaSha) {
      result = await redis.evalsha(
        luaSha, 1, bucketKey, maxTokens, refillRate, now, 1
      );
    } else {
      result = await redis.eval(
        TOKEN_BUCKET_LUA, 1, bucketKey, maxTokens, refillRate, now, 1
      );
    }

    const [allowed, remaining, retryAfterMs] = result;

    // Always set rate-limit headers (even on rejection)
    res.setHeader('X-RateLimit-Limit', refillRate);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, remaining));

    if (!allowed) {
      const retryAfterSec = Math.ceil(retryAfterMs / 1000);
      res.setHeader('Retry-After', retryAfterSec);
      res.setHeader(
        'X-RateLimit-Reset',
        Math.ceil(now + retryAfterSec)
      );
      return next(
        new AppError('Rate limit exceeded', 429, 'RATE_LIMIT_EXCEEDED')
      );
    }

    next();
  } catch (err) {
    logger.error('Rate limiter error', { errMessage: err.message });
    // Fail-open: allow the request if the rate limiter is unavailable
    next();
  }
}

module.exports = rateLimiter;
