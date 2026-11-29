'use strict';

const express = require('express');
const subscriptionController = require('../controllers/subscriptionController');
const { authenticate, requireOwnerOrAdmin } = require('../middlewares/authenticate');
const {
  validateUuidParam,
  validateUuidBody,
  requireFields,
  validateEnum,
  ALLOWED_BILLING_CYCLES,
} = require('../middlewares/validate');

const router = express.Router();

router.use(authenticate);

// Consumer subscribes to an API plan (dummy plan without payment)
router.post(
  '/',
  requireFields(['planId']),
  validateUuidBody('planId'),
  validateUuidBody('apiId'),
  validateUuidBody('consumerId'),
  validateEnum('billingCycle', ALLOWED_BILLING_CYCLES, 'INVALID_BILLING_CYCLE'),
  subscriptionController.subscribe
);

// List subscriptions for a consumer
router.get(
  '/consumer/:consumerId',
  validateUuidParam('consumerId'),
  requireOwnerOrAdmin('consumerId'),
  subscriptionController.listByConsumer
);

// Get subscription details
router.get('/:id', validateUuidParam('id'), subscriptionController.getById);

// Change plan (upgrade/downgrade dummy plan without payment)
router.put(
  '/:id/plan',
  validateUuidParam('id'),
  requireFields(['planId']),
  validateUuidBody('planId'),
  validateEnum('billingCycle', ALLOWED_BILLING_CYCLES, 'INVALID_BILLING_CYCLE'),
  subscriptionController.changePlan
);

// Cancel, pause, resume
router.post('/:id/cancel', validateUuidParam('id'), subscriptionController.cancel);
router.post('/:id/pause', validateUuidParam('id'), subscriptionController.pause);
router.post('/:id/resume', validateUuidParam('id'), subscriptionController.resume);

// Quota & audit history
router.get('/:id/quota', validateUuidParam('id'), subscriptionController.getQuota);
router.get('/:id/history', validateUuidParam('id'), subscriptionController.getHistory);

module.exports = router;
