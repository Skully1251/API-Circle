'use strict';

const express = require('express');
const apiKeyController = require('../controllers/apiKeyController');
const { authenticate, requireSelfOrAdmin } = require('../middlewares/authenticate');
const {
  validateUuidParam,
  validateUuidBody,
  requireFields,
  validateKeyName,
  validateOptionalDate,
} = require('../middlewares/validate');

const router = express.Router();

router.use(authenticate);

// Issue a new API key (consumerId defaults to req.user.id if omitted)
router.post(
  '/',
  requireFields(['subscriptionId', 'apiId']),
  validateUuidBody('consumerId', { optional: true }),
  validateUuidBody('subscriptionId'),
  validateUuidBody('apiId'),
  validateKeyName('name'),
  validateOptionalDate('expiresAt'),
  apiKeyController.issueKey
);

// List keys for a consumer
router.get(
  '/consumer/:consumerId',
  validateUuidParam('consumerId'),
  requireSelfOrAdmin('consumerId'),
  apiKeyController.listConsumerKeys
);

// Get single key metadata
router.get(
  '/:id',
  validateUuidParam('id'),
  apiKeyController.getKeyById
);

// Rotate an API key (revokes old key and issues replacement)
router.post(
  '/:id/rotate',
  validateUuidParam('id'),
  validateOptionalDate('expiresAt'),
  apiKeyController.rotateKey
);

// Revoke an API key
router.delete(
  '/:id',
  validateUuidParam('id'),
  apiKeyController.revokeKey
);

// Get usage audit logs for an API key
router.get(
  '/:id/usage',
  validateUuidParam('id'),
  apiKeyController.getKeyUsage
);

module.exports = router;
