'use strict';

const planService = require('../services/planService');

const planController = {
  async listByApi(req, res, next) {
    try {
      const plans = await planService.listApiPlans(req.params.apiId);
      return res.status(200).json({ plans });
    } catch (err) {
      return next(err);
    }
  },

  async createForApi(req, res, next) {
    try {
      const plan = await planService.createPlan(req.params.apiId, req.body);
      return res.status(201).json({ plan });
    } catch (err) {
      return next(err);
    }
  },

  async getById(req, res, next) {
    try {
      const plan = await planService.getPlanById(req.params.id);
      return res.status(200).json({ plan });
    } catch (err) {
      return next(err);
    }
  },

  async update(req, res, next) {
    try {
      const plan = await planService.updatePlan(req.params.id, req.body);
      return res.status(200).json({ plan });
    } catch (err) {
      return next(err);
    }
  },

  async remove(req, res, next) {
    try {
      const result = await planService.deletePlan(req.params.id);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = planController;
