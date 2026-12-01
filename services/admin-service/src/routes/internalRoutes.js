'use strict';

const express = require('express');
const adminController = require('../controllers/adminController');
const { requireFields } = require('../middlewares/validate');

const router = express.Router();

// Internal endpoints for other microservices to emit audit logs and security alerts
router.post(
  '/audit-logs',
  requireFields(['actorId', 'action', 'resourceType']),
  adminController.createAuditLogInternal
);

router.post(
  '/security-alerts',
  requireFields(['alertType', 'title']),
  adminController.createSecurityAlert
);

module.exports = router;
