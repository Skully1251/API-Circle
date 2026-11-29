'use strict';

const ConsumerSubscription = require('../models/ConsumerSubscription');
const Plan = require('../models/Plan');
const UsageQuota = require('../models/UsageQuota');
const { redis, KEYS } = require('../config/redis');
const rabbitmq = require('../utils/rabbitmq');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

const quotaService = {
  /**
   * Returns current period quota consumption for a subscription, combining DB & Redis counters.
   */
  async getQuota(subscriptionId, requester) {
    const subscription = await ConsumerSubscription.findById(subscriptionId);
    if (!subscription) {
      throw new AppError('Subscription not found', 404, 'SUBSCRIPTION_NOT_FOUND');
    }

    if (requester) {
      const isAdmin = Array.isArray(requester.roles) && requester.roles.includes('admin');
      if (subscription.consumer_id !== requester.id && !isAdmin) {
        throw new AppError('Access denied for this subscription quota', 403, 'FORBIDDEN');
      }
    }

    const [plan, dbUsage] = await Promise.all([
      Plan.findById(subscription.plan_id),
      UsageQuota.getUsage(subscriptionId),
    ]);

    let redisMonthlyCount = 0;
    try {
      const raw = await redis.get(KEYS.quota(subscriptionId));
      if (raw !== null) {
        const parsed = Number.parseInt(raw, 10);
        if (!Number.isNaN(parsed)) redisMonthlyCount = parsed;
      }
    } catch (err) {
      logger.warn('Redis read failed for quota counter', { errMessage: err.message });
    }

    const dbMonthlyCount = dbUsage?.request_count ?? 0;
    const monthlyUsed = Math.max(dbMonthlyCount, redisMonthlyCount);
    const dailyUsed = dbUsage?.daily_request_count ?? 0;

    const monthlyLimit = plan?.request_limit_monthly ?? null;
    const dailyLimit = plan?.request_limit_daily ?? null;

    const monthlyRemaining =
      monthlyLimit !== null ? Math.max(0, monthlyLimit - monthlyUsed) : null;
    const dailyRemaining =
      dailyLimit !== null ? Math.max(0, dailyLimit - dailyUsed) : null;

    const utilizationPercent =
      monthlyLimit && monthlyLimit > 0
        ? Math.min(100, Math.round((monthlyUsed / monthlyLimit) * 10000) / 100)
        : 0;

    return {
      subscriptionId,
      status: subscription.status,
      planId: subscription.plan_id,
      planName: plan?.name || null,
      planSlug: plan?.slug || null,
      periodStart: dbUsage?.period_start || subscription.current_period_start,
      periodEnd: dbUsage?.period_end || subscription.current_period_end,
      monthly: {
        used: monthlyUsed,
        limit: monthlyLimit,
        remaining: monthlyRemaining,
        utilizationPercent,
      },
      daily: {
        used: dailyUsed,
        limit: dailyLimit,
        remaining: dailyRemaining,
      },
      rateLimits: {
        perSecond: plan?.rate_limit_per_second ?? null,
        perMinute: plan?.rate_limit_per_minute ?? null,
      },
      lastRequestAt: dbUsage?.last_request_at || null,
    };
  },

  /**
   * Increments usage quota in PostgreSQL and Redis, and dispatches 80%/100% alerts to RabbitMQ.
   */
  async incrementQuota(subscriptionId) {
    const subscription = await ConsumerSubscription.findById(subscriptionId);
    if (!subscription) {
      throw new AppError('Subscription not found', 404, 'SUBSCRIPTION_NOT_FOUND');
    }

    const [updatedQuota, plan] = await Promise.all([
      UsageQuota.incrementRequestCount(subscriptionId),
      Plan.findById(subscription.plan_id),
    ]);

    let redisCount = updatedQuota?.request_count ?? 1;
    try {
      redisCount = await redis.incr(KEYS.quota(subscriptionId));
      await redis.expire(KEYS.quota(subscriptionId), KEYS.QUOTA_TTL);
    } catch (err) {
      logger.warn('Redis increment failed for quota', { errMessage: err.message });
    }

    const used = Math.max(updatedQuota?.request_count ?? 0, redisCount);
    const limit = plan?.request_limit_monthly ?? null;

    if (limit && limit > 0) {
      const prevUsed = used - 1;
      const prevPct = (prevUsed / limit) * 100;
      const currPct = (used / limit) * 100;

      if (prevPct < 100 && currPct >= 100) {
        await rabbitmq.publishNotification({
          type: 'quota.alert',
          threshold: 100,
          userId: subscription.consumer_id,
          subscriptionId,
          apiId: subscription.api_id,
          used,
          limit,
        });
      } else if (prevPct < 80 && currPct >= 80) {
        await rabbitmq.publishNotification({
          type: 'quota.alert',
          threshold: 80,
          userId: subscription.consumer_id,
          subscriptionId,
          apiId: subscription.api_id,
          used,
          limit,
        });
      }
    }

    return {
      subscriptionId,
      monthlyUsed: used,
      dailyUsed: updatedQuota?.daily_request_count ?? 0,
      monthlyLimit: limit,
    };
  },
};

module.exports = quotaService;
