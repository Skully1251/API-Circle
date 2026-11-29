'use strict';

const express = require('express');
const planController = require('../controllers/planController');
const { authenticate, requireRole } = require('../middlewares/authenticate');
const {
  validateUuidParam,
  validateSlug,
  validatePlanPayload,
} = require('../middlewares/validate');

const router = express.Router();

router.get('/:id', validateUuidParam('id'), planController.getById);

router.put(
  '/:id',
  authenticate,
  requireRole('provider', 'admin'),
  validateUuidParam('id'),
  validateSlug('slug'),
  validatePlanPayload,
  planController.update
);

router.delete(
  '/:id',
  authenticate,
  requireRole('provider', 'admin'),
  validateUuidParam('id'),
  planController.remove
);

module.exports = router;
