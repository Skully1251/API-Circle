'use strict';

const express = require('express');
const subscriptionController = require('../controllers/subscriptionController');
const { validateUuidParam } = require('../middlewares/validate');

const router = express.Router();

router.get('/subscriptions/verify', subscriptionController.verifyInternal);
router.post(
  '/subscriptions/:id/quota/increment',
  validateUuidParam('id'),
  subscriptionController.incrementQuotaInternal
);

module.exports = router;
