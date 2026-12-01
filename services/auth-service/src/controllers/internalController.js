'use strict';

const adminUserService = require('../services/adminUserService');

const internalController = {
  async listUsers(req, res, next) {
    try {
      const { search, role, isActive, page, limit } = req.query;
      let parsedActive;
      if (isActive === 'true') parsedActive = true;
      else if (isActive === 'false') parsedActive = false;

      const result = await adminUserService.listUsers({
        search,
        role,
        isActive: parsedActive,
        page,
        limit,
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async getUser(req, res, next) {
    try {
      const user = await adminUserService.getUserWithRoles(req.params.userId);
      return res.status(200).json({ user });
    } catch (err) {
      return next(err);
    }
  },

  async addUserRole(req, res, next) {
    try {
      const { role, assignedBy } = req.body;
      const result = await adminUserService.addRoleToUser({
        userId: req.params.userId,
        roleName: role,
        assignedBy: assignedBy || null,
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async removeUserRole(req, res, next) {
    try {
      const result = await adminUserService.removeRoleFromUser({
        userId: req.params.userId,
        roleName: req.params.roleName,
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async updateUserStatus(req, res, next) {
    try {
      const { isActive } = req.body;
      const user = await adminUserService.updateUserStatus({
        userId: req.params.userId,
        isActive,
      });
      return res.status(200).json({ user });
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = internalController;
