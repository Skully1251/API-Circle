'use strict';

const express = require('express');
const apiKeyController = require('../controllers/apiKeyController');
const { validateUuidParam, requireFields } = require('../middlewares/validate');

const router = express.Router();

// Internal validation endpoint
router.post(
  '/api-keys/validate',
  requireFields(['apiKey']),
  apiKeyController.validateKeyInternal
);

// Internal bulk revocation when a subscription is cancelled
router.post(
  '/subscriptions/:subscriptionId/revoke',
  validateUuidParam('subscriptionId'),
  apiKeyController.revokeSubscriptionKeysInternal
);

module.exports = router;
