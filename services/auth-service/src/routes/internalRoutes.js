'use strict';

const express = require('express');
const internalController = require('../controllers/internalController');
const { requireFields, validateUuidParam } = require('../middlewares/validate');

const router = express.Router();

// Internal user & role management endpoints (called by admin-service)
router.get('/users', internalController.listUsers);
router.get('/users/:userId', validateUuidParam('userId'), internalController.getUser);

router.post(
  '/users/:userId/roles',
  validateUuidParam('userId'),
  requireFields(['role']),
  internalController.addUserRole
);

router.delete(
  '/users/:userId/roles/:roleName',
  validateUuidParam('userId'),
  internalController.removeUserRole
);

router.patch(
  '/users/:userId/status',
  validateUuidParam('userId'),
  internalController.updateUserStatus
);

module.exports = router;
