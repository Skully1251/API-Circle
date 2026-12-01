'use strict';

const Plan = require('../models/Plan');
const ConsumerSubscription = require('../models/ConsumerSubscription');
const UsageQuota = require('../models/UsageQuota');
const SubscriptionHistory = require('../models/SubscriptionHistory');
const config = require('../config/env');
const { redis, KEYS } = require('../config/redis');
const rabbitmq = require('../utils/rabbitmq');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

function computePeriodBounds(billingCycle = 'monthly', fromDate = new Date()) {
  const periodStart = new Date(fromDate);
  const periodEnd = new Date(fromDate);

  if (billingCycle === 'yearly') {
    periodEnd.setUTCFullYear(periodEnd.getUTCFullYear() + 1);
  } else {
    periodEnd.setUTCMonth(periodEnd.getUTCMonth() + 1);
  }

  return { periodStart, periodEnd };
}

function buildRedisSubscriptionPayload(subscription, plan) {
  return {
    subscriptionId: subscription.id,
    consumerId: subscription.consumer_id,
    apiId: subscription.api_id,
    planId: subscription.plan_id,
    planName: plan?.name || null,
    planSlug: plan?.slug || null,
    status: subscription.status,
    billingCycle: subscription.billing_cycle,
    rateLimitPerSecond: plan?.rate_limit_per_second ?? null,
    rateLimitPerMinute: plan?.rate_limit_per_minute ?? null,
    requestLimitDaily: plan?.request_limit_daily ?? null,
    requestLimitMonthly: plan?.request_limit_monthly ?? null,
    currentPeriodStart: subscription.current_period_start,
    currentPeriodEnd: subscription.current_period_end,
  };
}

async function syncSubscriptionToRedis(subscription, plan) {
  const payload = buildRedisSubscriptionPayload(subscription, plan);
  const serialized = JSON.stringify(payload);

  try {
    await redis.set(
      KEYS.subscription(subscription.id),
      serialized,
      'EX',
      KEYS.SUBSCRIPTION_TTL
    );

    if (subscription.status === 'active') {
      await redis.set(
        KEYS.consumerApi(subscription.consumer_id, subscription.api_id),
        serialized,
        'EX',
        KEYS.CONSUMER_API_TTL
      );
      // Initialize gateway monthly quota key (sub:quota:{subscriptionId}) if not present
      await redis.set(KEYS.quota(subscription.id), '0', 'EX', KEYS.QUOTA_TTL, 'NX');
    } else {
      await redis.del(KEYS.consumerApi(subscription.consumer_id, subscription.api_id));
    }
  } catch (err) {
    logger.warn('Failed to sync subscription state to Redis', {
      errMessage: err.message,
      subscriptionId: subscription.id,
    });
  }
}

function assertOwnershipOrAdmin(subscription, requester) {
  if (!requester) return;
  const isAdmin = Array.isArray(requester.roles) && requester.roles.includes('admin');
  if (subscription.consumer_id !== requester.id && !isAdmin) {
    throw new AppError('Access denied for this subscription', 403, 'FORBIDDEN');
  }
}

const subscriptionService = {
  /**
   * Subscribes a consumer to any plan (Free / Basic / Pro) as a dummy selection without payment.
   */
  async subscribe({ consumerId, planId, apiId, billingCycle = 'monthly' }) {
    const plan = await Plan.findById(planId);
    if (!plan) {
      throw new AppError('Subscription plan not found', 404, 'PLAN_NOT_FOUND');
    }
    if (!plan.is_active) {
      throw new AppError('Subscription plan is not active', 400, 'PLAN_INACTIVE');
    }
    if (apiId && apiId !== plan.api_id) {
      throw new AppError('Plan does not belong to the specified API', 400, 'PLAN_API_MISMATCH');
    }

    const resolvedApiId = plan.api_id;

    if (config.apiCatalogServiceUrl) {
      let apiDetails = null;
      try {
        const res = await fetch(`${config.apiCatalogServiceUrl}/api/v1/apis/${resolvedApiId}`, {
          signal: AbortSignal.timeout(2500),
        });
        if (res.ok) {
          apiDetails = await res.json();
        }
      } catch (err) {
        logger.warn('Could not verify API owner from catalog service', {
          apiId: resolvedApiId,
          errMessage: err.message,
        });
      }

      if (apiDetails?.provider_id && apiDetails.provider_id === consumerId) {
        throw new AppError(
          'Providers cannot subscribe to their own API',
          403,
          'SELF_SUBSCRIPTION_NOT_ALLOWED'
        );
      }
    }

    const activeForApi = await ConsumerSubscription.findActiveByConsumerAndApi(
      consumerId,
      resolvedApiId
    );
    if (activeForApi) {
      if (activeForApi.plan_id === planId) {
        throw new AppError(
          'Consumer is already subscribed to this plan',
          409,
          'ALREADY_SUBSCRIBED'
        );
      }
      throw new AppError(
        'Consumer already has an active subscription for this API; use plan change to switch tiers',
        409,
        'ACTIVE_SUBSCRIPTION_EXISTS'
      );
    }

    const { periodStart, periodEnd } = computePeriodBounds(billingCycle);

    // If consumer previously had a cancelled/expired subscription for this exact plan, reactivate it
    const existingForPlan = await ConsumerSubscription.findByConsumerAndPlan(consumerId, planId);
    let subscription;
    if (existingForPlan) {
      subscription = await ConsumerSubscription.renew(existingForPlan.id, periodStart, periodEnd);
    } else {
      subscription = await ConsumerSubscription.create({
        consumerId,
        planId,
        apiId: resolvedApiId,
        billingCycle,
        periodStart,
        periodEnd,
      });
    }

    const quota = await UsageQuota.createOrGet({
      subscriptionId: subscription.id,
      periodStart: subscription.current_period_start,
      periodEnd: subscription.current_period_end,
    });

    await SubscriptionHistory.record({
      subscriptionId: subscription.id,
      eventType: existingForPlan ? 'renewed' : 'created',
      toPlanId: plan.id,
      metadata: { billingCycle, paymentRequired: false },
    });

    await syncSubscriptionToRedis(subscription, plan);

    await rabbitmq.publishNotification({
      type: 'subscription.created',
      userId: consumerId,
      subscriptionId: subscription.id,
      apiId: resolvedApiId,
      planId: plan.id,
      planName: plan.name,
      planSlug: plan.slug,
    });

    return { subscription, plan, quota };
  },

  /**
   * Lists subscriptions for a consumer (defaults to all non-deleted; can filter by status).
   */
  async listConsumerSubscriptions(consumerId, { status } = {}) {
    const subs = await ConsumerSubscription.findByConsumer(consumerId);
    if (status) {
      return subs.filter((s) => s.status === status);
    }
    return subs;
  },

  /**
   * Gets a single subscription with its plan and current period quota.
   */
  async getSubscriptionById(id, requester) {
    const subscription = await ConsumerSubscription.findById(id);
    if (!subscription) {
      throw new AppError('Subscription not found', 404, 'SUBSCRIPTION_NOT_FOUND');
    }
    assertOwnershipOrAdmin(subscription, requester);

    const [plan, quota] = await Promise.all([
      Plan.findById(subscription.plan_id),
      UsageQuota.getUsage(subscription.id),
    ]);

    return { ...subscription, plan, quota };
  },

  /**
   * Switches a consumer's active subscription to another plan (Free/Basic/Pro) without payment.
   */
  async changePlan(id, { planId, billingCycle }, requester) {
    const subscription = await ConsumerSubscription.findById(id);
    if (!subscription) {
      throw new AppError('Subscription not found', 404, 'SUBSCRIPTION_NOT_FOUND');
    }
    assertOwnershipOrAdmin(subscription, requester);

    if (subscription.status !== 'active') {
      throw new AppError(
        'Only active subscriptions can change plans',
        400,
        'SUBSCRIPTION_NOT_ACTIVE'
      );
    }
    if (subscription.plan_id === planId) {
      throw new AppError('Subscription is already on the selected plan', 400, 'SAME_PLAN');
    }

    const [oldPlan, newPlan] = await Promise.all([
      Plan.findById(subscription.plan_id),
      Plan.findById(planId),
    ]);

    if (!newPlan) {
      throw new AppError('Target subscription plan not found', 404, 'PLAN_NOT_FOUND');
    }
    if (!newPlan.is_active) {
      throw new AppError('Target subscription plan is not active', 400, 'PLAN_INACTIVE');
    }
    if (newPlan.api_id !== subscription.api_id) {
      throw new AppError(
        'Target plan does not belong to the subscribed API',
        400,
        'PLAN_API_MISMATCH'
      );
    }

    const eventType =
      Number(newPlan.price_monthly) >= Number(oldPlan?.price_monthly ?? 0)
        ? 'upgraded'
        : 'downgraded';

    const updated = await ConsumerSubscription.updatePlan(id, planId, billingCycle);

    await SubscriptionHistory.record({
      subscriptionId: id,
      eventType,
      fromPlanId: subscription.plan_id,
      toPlanId: planId,
      metadata: {
        fromPlanSlug: oldPlan?.slug || null,
        toPlanSlug: newPlan.slug,
        paymentRequired: false,
      },
    });

    await syncSubscriptionToRedis(updated, newPlan);

    await rabbitmq.publishNotification({
      type: `subscription.${eventType}`,
      userId: subscription.consumer_id,
      subscriptionId: id,
      apiId: subscription.api_id,
      fromPlanId: subscription.plan_id,
      toPlanId: planId,
      planName: newPlan.name,
    });

    return { subscription: updated, plan: newPlan, eventType };
  },

  /**
   * Cancels an active or paused subscription.
   */
  async cancelSubscription(id, { reason } = {}, requester) {
    const subscription = await ConsumerSubscription.findById(id);
    if (!subscription) {
      throw new AppError('Subscription not found', 404, 'SUBSCRIPTION_NOT_FOUND');
    }
    assertOwnershipOrAdmin(subscription, requester);

    if (subscription.status === 'cancelled') {
      throw new AppError('Subscription is already cancelled', 400, 'ALREADY_CANCELLED');
    }

    const updated = await ConsumerSubscription.updateStatus(id, 'cancelled', {
      cancelReason: reason,
    });

    await SubscriptionHistory.record({
      subscriptionId: id,
      eventType: 'cancelled',
      fromPlanId: subscription.plan_id,
      metadata: { reason: reason || null },
    });

    const plan = await Plan.findById(subscription.plan_id);
    await syncSubscriptionToRedis(updated, plan);

    if (config.apiKeyServiceUrl) {
      try {
        await fetch(
          `${config.apiKeyServiceUrl}/api/v1/internal/subscriptions/${id}/revoke`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason: reason || 'subscription_cancelled' }),
            signal: AbortSignal.timeout(2500),
          }
        );
      } catch (err) {
        logger.warn('Failed to notify api-key-service on subscription cancellation', {
          subscriptionId: id,
          errMessage: err.message,
        });
      }
    }

    await rabbitmq.publishNotification({
      type: 'subscription.cancelled',
      userId: subscription.consumer_id,
      subscriptionId: id,
      apiId: subscription.api_id,
      reason: reason || null,
    });

    return updated;
  },

  /**
   * Pauses an active subscription.
   */
  async pauseSubscription(id, requester) {
    const subscription = await ConsumerSubscription.findById(id);
    if (!subscription) {
      throw new AppError('Subscription not found', 404, 'SUBSCRIPTION_NOT_FOUND');
    }
    assertOwnershipOrAdmin(subscription, requester);

    if (subscription.status !== 'active') {
      throw new AppError('Only active subscriptions can be paused', 400, 'INVALID_STATE');
    }

    const updated = await ConsumerSubscription.updateStatus(id, 'paused');
    await SubscriptionHistory.record({
      subscriptionId: id,
      eventType: 'paused',
      fromPlanId: subscription.plan_id,
    });

    const plan = await Plan.findById(subscription.plan_id);
    await syncSubscriptionToRedis(updated, plan);
    return updated;
  },

  /**
   * Resumes a paused subscription.
   */
  async resumeSubscription(id, requester) {
    const subscription = await ConsumerSubscription.findById(id);
    if (!subscription) {
      throw new AppError('Subscription not found', 404, 'SUBSCRIPTION_NOT_FOUND');
    }
    assertOwnershipOrAdmin(subscription, requester);

    if (subscription.status !== 'paused') {
      throw new AppError('Only paused subscriptions can be resumed', 400, 'INVALID_STATE');
    }

    const updated = await ConsumerSubscription.updateStatus(id, 'active');
    await SubscriptionHistory.record({
      subscriptionId: id,
      eventType: 'resumed',
      toPlanId: subscription.plan_id,
    });

    const plan = await Plan.findById(subscription.plan_id);
    await syncSubscriptionToRedis(updated, plan);
    return updated;
  },

  /**
   * Retrieves audit history for a subscription.
   */
  async getSubscriptionHistory(id, requester) {
    const subscription = await ConsumerSubscription.findById(id);
    if (!subscription) {
      throw new AppError('Subscription not found', 404, 'SUBSCRIPTION_NOT_FOUND');
    }
    assertOwnershipOrAdmin(subscription, requester);

    return SubscriptionHistory.findBySubscription(id);
  },

  /**
   * Internal verification for api-key-service and api-gateway.
   */
  async verifyActiveSubscription({ subscriptionId, consumerId, apiId }) {
    if (subscriptionId) {
      try {
        const cached = await redis.get(KEYS.subscription(subscriptionId));
        if (cached) {
          const parsed = JSON.parse(cached);
          return { active: parsed.status === 'active', ...parsed };
        }
      } catch (err) {
        logger.warn('Redis read failed during subscription verify', { errMessage: err.message });
      }

      const sub = await ConsumerSubscription.findById(subscriptionId);
      if (!sub) return { active: false };
      const plan = await Plan.findById(sub.plan_id);
      await syncSubscriptionToRedis(sub, plan);
      return {
        active: sub.status === 'active',
        ...buildRedisSubscriptionPayload(sub, plan),
      };
    }

    if (consumerId && apiId) {
      try {
        const cached = await redis.get(KEYS.consumerApi(consumerId, apiId));
        if (cached) {
          const parsed = JSON.parse(cached);
          return { active: parsed.status === 'active', ...parsed };
        }
      } catch (err) {
        logger.warn('Redis read failed during consumer-api verify', { errMessage: err.message });
      }

      const sub = await ConsumerSubscription.findActiveByConsumerAndApi(consumerId, apiId);
      if (!sub) return { active: false };
      const plan = await Plan.findById(sub.plan_id);
      await syncSubscriptionToRedis(sub, plan);
      return {
        active: sub.status === 'active',
        ...buildRedisSubscriptionPayload(sub, plan),
      };
    }

    throw new AppError(
      'Either subscriptionId or (consumerId and apiId) is required',
      400,
      'VALIDATION_ERROR'
    );
  },
};

module.exports = subscriptionService;
