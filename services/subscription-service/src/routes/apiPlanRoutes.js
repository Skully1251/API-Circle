'use strict';

const express = require('express');
const planController = require('../controllers/planController');
const { authenticate, requireRole } = require('../middlewares/authenticate');
const {
  validateUuidParam,
  requireFields,
  validateSlug,
  validatePlanPayload,
} = require('../middlewares/validate');

const router = express.Router({ mergeParams: true });

// Public / authenticated catalog listing of plans for an API
router.get('/', validateUuidParam('apiId'), planController.listByApi);

// Provider / Admin creates a pricing tier (Free, Basic, Pro, etc.) for an API
router.post(
  '/',
  authenticate,
  requireRole('provider', 'admin'),
  validateUuidParam('apiId'),
  requireFields(['name']),
  validateSlug('slug'),
  validatePlanPayload,
  planController.createForApi
);

module.exports = router;
