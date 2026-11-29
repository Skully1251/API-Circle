'use strict';

const express = require('express');
const analyticsController = require('../controllers/analyticsController');
const { authenticate, requireRole, requireOwnerOrAdmin } = require('../middlewares/authenticate');
const { validateUuidParam } = require('../middlewares/validate');

const router = express.Router();

router.get(
  '/apis/:apiId/usage',
  authenticate,
  requireRole('provider', 'admin'),
  validateUuidParam('apiId'),
  analyticsController.getApiUsage
);

router.get(
  '/apis/:apiId/endpoints',
  authenticate,
  requireRole('provider', 'admin'),
  validateUuidParam('apiId'),
  analyticsController.getApiEndpoints
);

router.get(
  '/apis/:apiId/logs',
  authenticate,
  requireRole('provider', 'admin'),
  validateUuidParam('apiId'),
  analyticsController.getApiLogs
);

router.get(
  '/consumers/:consumerId/usage',
  authenticate,
  validateUuidParam('consumerId'),
  requireOwnerOrAdmin('consumerId'),
  analyticsController.getConsumerUsage
);

router.get(
  '/overview',
  authenticate,
  requireRole('admin'),
  analyticsController.getPlatformOverview
);

module.exports = router;
