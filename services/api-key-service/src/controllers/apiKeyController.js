'use strict';

const apiKeyService = require('../services/apiKeyService');
const AppError = require('../utils/AppError');

const apiKeyController = {
  async issueKey(req, res, next) {
    try {
      const requestedConsumerId = req.body.consumerId || req.user.id;
      const isAdmin = req.user?.roles?.includes('admin');
      if (!isAdmin && requestedConsumerId !== req.user.id) {
        throw new AppError('Cannot issue an API key for another consumer', 403, 'FORBIDDEN');
      }

      const result = await apiKeyService.issueKey({
        consumerId: requestedConsumerId,
        subscriptionId: req.body.subscriptionId,
        apiId: req.body.apiId,
        name: req.body.name,
        expiresAt: req.body.expiresAt,
        plan: req.body.plan,
      });

      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async listConsumerKeys(req, res, next) {
    try {
      const apiKeys = await apiKeyService.listConsumerKeys(req.params.consumerId);
      return res.status(200).json({ apiKeys });
    } catch (err) {
      return next(err);
    }
  },

  async getKeyById(req, res, next) {
    try {
      const apiKey = await apiKeyService.getKeyById(req.params.id);
      const isAdmin = req.user?.roles?.includes('admin');
      if (!isAdmin && apiKey.consumer_id !== req.user.id) {
        throw new AppError('You do not have permission to view this API key', 403, 'FORBIDDEN');
      }
      return res.status(200).json({ apiKey });
    } catch (err) {
      return next(err);
    }
  },

  async rotateKey(req, res, next) {
    try {
      const isAdmin = req.user?.roles?.includes('admin');
      const result = await apiKeyService.rotateKey(req.params.id, {
        actorId: req.user.id,
        isAdmin,
        expiresAt: req.body?.expiresAt,
        plan: req.body?.plan,
      });
      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async revokeKey(req, res, next) {
    try {
      const isAdmin = req.user?.roles?.includes('admin');
      const result = await apiKeyService.revokeKey(req.params.id, {
        reason: req.body?.reason || req.query?.reason,
        actorId: req.user.id,
        isAdmin,
      });
      return res.status(200).json({ message: 'API key revoked', apiKey: result });
    } catch (err) {
      return next(err);
    }
  },

  async getKeyUsage(req, res, next) {
    try {
      const isAdmin = req.user?.roles?.includes('admin');
      const logs = await apiKeyService.getKeyUsageLogs(req.params.id, {
        limit: req.query.limit,
        actorId: req.user.id,
        isAdmin,
      });
      return res.status(200).json({ logs });
    } catch (err) {
      return next(err);
    }
  },

  async validateKeyInternal(req, res, next) {
    try {
      const result = await apiKeyService.validateApiKey(req.body?.apiKey, {
        ip: req.body?.ip,
        endpoint: req.body?.endpoint,
        method: req.body?.method,
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async revokeSubscriptionKeysInternal(req, res, next) {
    try {
      const result = await apiKeyService.revokeSubscriptionKeys(
        req.params.subscriptionId,
        req.body?.reason
      );
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = apiKeyController;
