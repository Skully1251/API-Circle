'use strict';

const { redis, KEYS } = require('../config/redis');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

/**
 * Step 9: Monthly quota enforcement.
 * Atomically increments the quota counter in Redis (sub:quota:{subscriptionId})
 * and compares against the plan's monthly limit.
 * If exceeded → 403 Forbidden.
 */
async function quotaChecker(req, res, next) {
  const { keyMetadata } = req;
  if (!keyMetadata || !keyMetadata.subscriptionId) {
    return next();
  }

  const subscriptionId = keyMetadata.subscriptionId;

  try {
    // Read subscription metadata for monthly limit
    let monthlyLimit = null;
    const subData = await redis.get(KEYS.subscription(subscriptionId));
    if (subData) {
      const sub = JSON.parse(subData);
      monthlyLimit = sub.requestLimitMonthly;
    }

    // No quota enforcement if limit is not configured
    if (!monthlyLimit || monthlyLimit <= 0) {
      return next();
    }

    // Atomically increment and read the quota counter
    const currentCount = await redis.incr(KEYS.quota(subscriptionId));
    await redis.expire(KEYS.quota(subscriptionId), KEYS.QUOTA_TTL);

    // Attach quota metadata for downstream use / telemetry
    req.quotaUsed = currentCount;
    req.quotaLimit = monthlyLimit;

    // Set quota headers on every response
    res.setHeader('X-Quota-Limit', monthlyLimit);
    res.setHeader('X-Quota-Used', currentCount);
    res.setHeader(
      'X-Quota-Remaining',
      Math.max(0, monthlyLimit - currentCount)
    );

    if (currentCount > monthlyLimit) {
      return next(
        new AppError(
          'Monthly API quota exceeded. Upgrade your plan or wait for the next billing period.',
          403,
          'QUOTA_EXCEEDED'
        )
      );
    }

    next();
  } catch (err) {
    logger.error('Quota checker error', { errMessage: err.message });
    // Fail-open: allow the request if quota check is unavailable
    next();
  }
}

module.exports = quotaChecker;
