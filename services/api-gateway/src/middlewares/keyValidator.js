'use strict';

const { createHash } = require('node:crypto');
const config = require('../config/env');
const { redis, KEYS } = require('../config/redis');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

/**
 * Computes the SHA-256 hex digest of the plaintext API key.
 */
function sha256(input) {
  return createHash('sha256').update(input).digest('hex');
}

/**
 * Steps 5–7: Key hashing, cache lookup, and subscription verification.
 *
 *  5. Computes SHA-256 hash of the plaintext key.
 *  6. Fetches key metadata from Redis (apikey:hash:{sha256}).
 *     If missing → 401 Unauthorized.
 *  7. Ensures key status is 'active' and subscription is present.
 */
async function keyValidator(req, _res, next) {
  try {
    // Step 5 — hash the plaintext key
    const keyHash = sha256(req.apiKey);
    req.keyHash = keyHash;

    // Step 6 — cache lookup (with internal api-key-service fallback on TTL expiry)
    let cached = await redis.get(KEYS.apiKeyHash(keyHash));
    if (!cached && config.nodeEnv !== 'test' && config.services?.apiKey) {
      try {
        const res = await fetch(`${config.services.apiKey}/api/v1/internal/api-keys/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: req.apiKey }),
          signal: AbortSignal.timeout(2500),
        });
        if (res.ok) {
          const validation = await res.json();
          if (validation?.valid) {
            cached = await redis.get(KEYS.apiKeyHash(keyHash));
          }
        }
      } catch (fallbackErr) {
        logger.warn('Fallback API key validation failed', { errMessage: fallbackErr.message });
      }
    }

    if (!cached) {
      return next(new AppError('Invalid API key', 401, 'API_KEY_INVALID'));
    }

    let metadata;
    try {
      metadata = JSON.parse(cached);
    } catch {
      return next(new AppError('Invalid API key', 401, 'API_KEY_INVALID'));
    }

    // Step 7 — subscription verification
    if (metadata.status !== 'active') {
      return next(
        new AppError(`API key is ${metadata.status}`, 403, 'API_KEY_INACTIVE')
      );
    }

    if (metadata.expiresAt && new Date(metadata.expiresAt).getTime() <= Date.now()) {
      return next(new AppError('API key has expired', 403, 'API_KEY_EXPIRED'));
    }

    if (!metadata.subscriptionId) {
      return next(
        new AppError(
          'API key has no associated subscription',
          403,
          'NO_SUBSCRIPTION'
        )
      );
    }

    req.keyMetadata = metadata;
    next();
  } catch (err) {
    logger.error('Key validation error', { errMessage: err.message });
    next(new AppError('Authentication service unavailable', 503, 'AUTH_UNAVAILABLE'));
  }
}

module.exports = keyValidator;
