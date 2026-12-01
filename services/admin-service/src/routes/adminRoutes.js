'use strict';

const express = require('express');
const adminController = require('../controllers/adminController');
const { authenticate, requireRole } = require('../middlewares/authenticate');
const { requireFields, validateUuidParam } = require('../middlewares/validate');

const router = express.Router();

// All /api/v1/admin routes require a valid JWT with the 'admin' role
router.use(authenticate, requireRole('admin'));

// Platform overview & settings
router.get('/overview', adminController.getOverview);
router.get('/settings', adminController.getSettings);
router.put('/settings/:key', requireFields(['value']), adminController.updateSetting);

// User & Role Management
router.get('/users', adminController.listUsers);
router.get('/users/:userId', validateUuidParam('userId'), adminController.getUser);
router.post(
  '/users/:userId/roles',
  validateUuidParam('userId'),
  requireFields(['role']),
  adminController.addUserRole
);
router.delete(
  '/users/:userId/roles/:role',
  validateUuidParam('userId'),
  adminController.removeUserRole
);
router.patch(
  '/users/:userId/status',
  validateUuidParam('userId'),
  adminController.updateUserStatus
);

// Moderation
router.get('/moderation', adminController.listModerationActions);
router.post(
  '/moderation',
  requireFields(['targetType', 'targetId', 'action', 'reason']),
  adminController.createModerationAction
);
router.patch(
  '/moderation/:id/resolve',
  validateUuidParam('id'),
  adminController.resolveModerationAction
);
router.post(
  '/providers/:userId/verify',
  validateUuidParam('userId'),
  adminController.verifyProvider
);
router.patch(
  '/apis/:apiId/status',
  validateUuidParam('apiId'),
  requireFields(['action', 'reason']),
  adminController.moderateApiStatus
);

// Security Audit Logs
router.get('/audit-logs', adminController.listAuditLogs);

// Security Alerts
router.get('/security-alerts', adminController.listSecurityAlerts);
router.post(
  '/security-alerts',
  requireFields(['alertType', 'title']),
  adminController.createSecurityAlert
);
router.patch(
  '/security-alerts/:id',
  validateUuidParam('id'),
  requireFields(['status']),
  adminController.updateSecurityAlertStatus
);

module.exports = router;
