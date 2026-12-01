'use strict';

const Plan = require('../models/Plan');
const { redis, KEYS } = require('../config/redis');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

function toSlug(name) {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const PLAN_FIELD_MAP = {
  name: 'name',
  slug: 'slug',
  description: 'description',
  priceMonthly: 'price_monthly',
  priceYearly: 'price_yearly',
  currency: 'currency',
  requestLimitDaily: 'request_limit_daily',
  requestLimitMonthly: 'request_limit_monthly',
  rateLimitPerSecond: 'rate_limit_per_second',
  rateLimitPerMinute: 'rate_limit_per_minute',
  isActive: 'is_active',
  isFeatured: 'is_featured',
  sortOrder: 'sort_order',
  features: 'features',
};

async function invalidatePlanCaches(planId, apiId) {
  const keys = [];
  if (planId) keys.push(KEYS.plan(planId));
  if (apiId) keys.push(KEYS.apiPlans(apiId));
  if (keys.length === 0) return;

  try {
    await redis.del(...keys);
  } catch (err) {
    logger.warn('Failed to invalidate plan caches in Redis', { errMessage: err.message });
  }
}

const planService = {
  /**
   * Lists all active plans (e.g., Free, Basic, Pro) for an API.
   */
  async listApiPlans(apiId) {
    const cacheKey = KEYS.apiPlans(apiId);
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (err) {
      logger.warn('Redis read failed for API plans', { errMessage: err.message });
    }

    const plans = await Plan.findByApi(apiId);
    try {
      await redis.set(cacheKey, JSON.stringify(plans), 'EX', KEYS.API_PLANS_TTL);
    } catch (err) {
      logger.warn('Redis write failed for API plans', { errMessage: err.message });
    }
    return plans;
  },

  /**
   * Retrieves a single plan by ID.
   */
  async getPlanById(planId) {
    const cacheKey = KEYS.plan(planId);
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (err) {
      logger.warn('Redis read failed for plan', { errMessage: err.message });
    }

    const plan = await Plan.findById(planId);
    if (!plan) {
      throw new AppError('Subscription plan not found', 404, 'PLAN_NOT_FOUND');
    }

    try {
      await redis.set(cacheKey, JSON.stringify(plan), 'EX', KEYS.PLAN_TTL);
    } catch (err) {
      logger.warn('Redis write failed for plan', { errMessage: err.message });
    }
    return plan;
  },

  /**
   * Creates a new subscription plan (Free, Basic, Pro, or custom tier) for an API.
   */
  async createPlan(apiId, payload) {
    const slug = payload.slug ? String(payload.slug).trim().toLowerCase() : toSlug(payload.name);
    if (!slug) {
      throw new AppError('Valid plan name or slug is required', 400, 'VALIDATION_ERROR');
    }

    const plan = await Plan.create({
      apiId,
      name: String(payload.name).trim(),
      slug,
      description: payload.description,
      priceMonthly: payload.priceMonthly ?? payload.price_monthly ?? 0,
      priceYearly: payload.priceYearly ?? payload.price_yearly ?? null,
      currency: payload.currency || 'USD',
      requestLimitDaily: payload.requestLimitDaily ?? payload.request_limit_daily ?? null,
      requestLimitMonthly: payload.requestLimitMonthly ?? payload.request_limit_monthly ?? null,
      rateLimitPerSecond: payload.rateLimitPerSecond ?? payload.rate_limit_per_second ?? null,
      rateLimitPerMinute: payload.rateLimitPerMinute ?? payload.rate_limit_per_minute ?? null,
      isFeatured: Boolean(payload.isFeatured ?? payload.is_featured),
      features: Array.isArray(payload.features) ? payload.features : [],
      sortOrder: payload.sortOrder ?? payload.sort_order ?? 0,
    });

    await invalidatePlanCaches(null, apiId);
    try {
      await redis.set(KEYS.plan(plan.id), JSON.stringify(plan), 'EX', KEYS.PLAN_TTL);
    } catch (err) {
      logger.warn('Redis write failed for newly created plan', { errMessage: err.message });
    }

    return plan;
  },

  /**
   * Updates an existing subscription plan.
   */
  async updatePlan(planId, payload) {
    const mapped = {};
    for (const [camel, snake] of Object.entries(PLAN_FIELD_MAP)) {
      if (payload[camel] !== undefined) {
        mapped[snake] = payload[camel];
      } else if (payload[snake] !== undefined) {
        mapped[snake] = payload[snake];
      }
    }

    if (Object.keys(mapped).length === 0) {
      throw new AppError('No valid fields provided for update', 400, 'VALIDATION_ERROR');
    }

    const updated = await Plan.update(planId, mapped);
    if (!updated) {
      throw new AppError('Subscription plan not found', 404, 'PLAN_NOT_FOUND');
    }

    await invalidatePlanCaches(planId, updated.api_id);
    return updated;
  },

  /**
   * Soft-deletes a subscription plan.
   */
  async deletePlan(planId) {
    const existing = await Plan.findById(planId);
    if (!existing) {
      throw new AppError('Subscription plan not found', 404, 'PLAN_NOT_FOUND');
    }

    await Plan.softDelete(planId);
    await invalidatePlanCaches(planId, existing.api_id);
    return { id: planId, deleted: true };
  },
};

module.exports = planService;
