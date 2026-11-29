'use strict';

const analyticsService = require('../services/analyticsService');
const ingestionService = require('../services/ingestionService');
const AppError = require('../utils/AppError');

async function getApiUsage(req, res, next) {
  try {
    const data = await analyticsService.getApiUsage(req.params.apiId, req.query);
    return res.status(200).json(data);
  } catch (err) {
    return next(err);
  }
}

async function getApiEndpoints(req, res, next) {
  try {
    const data = await analyticsService.getApiEndpoints(req.params.apiId, req.query);
    return res.status(200).json(data);
  } catch (err) {
    return next(err);
  }
}

async function getApiLogs(req, res, next) {
  try {
    const data = await analyticsService.getApiLogs(req.params.apiId, req.query);
    return res.status(200).json(data);
  } catch (err) {
    return next(err);
  }
}

async function getConsumerUsage(req, res, next) {
  try {
    const data = await analyticsService.getConsumerUsage(req.params.consumerId, req.query);
    return res.status(200).json(data);
  } catch (err) {
    return next(err);
  }
}

async function getPlatformOverview(req, res, next) {
  try {
    const data = await analyticsService.getPlatformOverview(req.query);
    return res.status(200).json(data);
  } catch (err) {
    return next(err);
  }
}

async function ingestEventsInternal(req, res, next) {
  try {
    const events = Array.isArray(req.body) ? req.body : req.body?.events;
    if (!Array.isArray(events) || events.length === 0) {
      throw new AppError('Request body must contain a non-empty events array', 400, 'VALIDATION_ERROR');
    }
    const result = await ingestionService.ingestBatch(events);
    return res.status(202).json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getApiUsage,
  getApiEndpoints,
  getApiLogs,
  getConsumerUsage,
  getPlatformOverview,
  ingestEventsInternal,
};
