'use strict';

const subscriptionService = require('../services/subscriptionService');
const quotaService = require('../services/quotaService');
const AppError = require('../utils/AppError');

const subscriptionController = {
  async subscribe(req, res, next) {
    try {
      const requestedConsumerId = req.body.consumerId || req.user.id;
      const isAdmin = Array.isArray(req.user?.roles) && req.user.roles.includes('admin');
      if (requestedConsumerId !== req.user.id && !isAdmin) {
        throw new AppError('Cannot create subscription for another consumer', 403, 'FORBIDDEN');
      }

      const result = await subscriptionService.subscribe({
        consumerId: requestedConsumerId,
        planId: req.body.planId,
        apiId: req.body.apiId,
        billingCycle: req.body.billingCycle || 'monthly',
      });

      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async listByConsumer(req, res, next) {
    try {
      const status = req.query.status ? String(req.query.status).trim() : undefined;
      const subscriptions = await subscriptionService.listConsumerSubscriptions(
        req.params.consumerId,
        { status }
      );
      return res.status(200).json({ subscriptions });
    } catch (err) {
      return next(err);
    }
  },

  async getById(req, res, next) {
    try {
      const subscription = await subscriptionService.getSubscriptionById(
        req.params.id,
        req.user
      );
      return res.status(200).json({ subscription });
    } catch (err) {
      return next(err);
    }
  },

  async changePlan(req, res, next) {
    try {
      const result = await subscriptionService.changePlan(
        req.params.id,
        {
          planId: req.body.planId,
          billingCycle: req.body.billingCycle,
        },
        req.user
      );
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async cancel(req, res, next) {
    try {
      const subscription = await subscriptionService.cancelSubscription(
        req.params.id,
        { reason: req.body?.reason },
        req.user
      );
      return res.status(200).json({ subscription });
    } catch (err) {
      return next(err);
    }
  },

  async pause(req, res, next) {
    try {
      const subscription = await subscriptionService.pauseSubscription(req.params.id, req.user);
      return res.status(200).json({ subscription });
    } catch (err) {
      return next(err);
    }
  },

  async resume(req, res, next) {
    try {
      const subscription = await subscriptionService.resumeSubscription(req.params.id, req.user);
      return res.status(200).json({ subscription });
    } catch (err) {
      return next(err);
    }
  },

  async getQuota(req, res, next) {
    try {
      const quota = await quotaService.getQuota(req.params.id, req.user);
      return res.status(200).json(quota);
    } catch (err) {
      return next(err);
    }
  },

  async getHistory(req, res, next) {
    try {
      const history = await subscriptionService.getSubscriptionHistory(req.params.id, req.user);
      return res.status(200).json({ history });
    } catch (err) {
      return next(err);
    }
  },

  async verifyInternal(req, res, next) {
    try {
      const result = await subscriptionService.verifyActiveSubscription({
        subscriptionId: req.query.subscriptionId,
        consumerId: req.query.consumerId,
        apiId: req.query.apiId,
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async incrementQuotaInternal(req, res, next) {
    try {
      const result = await quotaService.incrementQuota(req.params.id);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = subscriptionController;
