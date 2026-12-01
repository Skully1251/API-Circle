'use strict';

const userAdminService = require('../services/userAdminService');
const moderationService = require('../services/moderationService');
const auditService = require('../services/auditService');
const securityService = require('../services/securityService');
const platformService = require('../services/platformService');

function extractMeta(req) {
  return {
    ipAddress: req.ip || req.headers['x-forwarded-for'] || null,
    userAgent: req.get('user-agent') || null,
  };
}

const adminController = {
  // --- Platform Overview & Settings ---
  async getOverview(req, res, next) {
    try {
      const overview = await platformService.getOverview({
        authHeader: req.get('authorization'),
      });
      return res.status(200).json(overview);
    } catch (err) {
      return next(err);
    }
  },

  async getSettings(_req, res, next) {
    try {
      const settings = await platformService.getSettings();
      return res.status(200).json({ settings });
    } catch (err) {
      return next(err);
    }
  },

  async updateSetting(req, res, next) {
    try {
      const { value, description } = req.body;
      const setting = await platformService.updateSetting({
        key: req.params.key,
        value,
        description,
        actor: req.user,
        meta: extractMeta(req),
      });
      return res.status(200).json({ setting });
    } catch (err) {
      return next(err);
    }
  },

  // --- User & Role Management ---
  async listUsers(req, res, next) {
    try {
      const { search, role, isActive, page, limit } = req.query;
      const result = await userAdminService.listUsers({ search, role, isActive, page, limit });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async getUser(req, res, next) {
    try {
      const result = await userAdminService.getUser(req.params.userId);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async addUserRole(req, res, next) {
    try {
      const { role } = req.body;
      const result = await userAdminService.addRole({
        userId: req.params.userId,
        role,
        actor: req.user,
        meta: extractMeta(req),
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async removeUserRole(req, res, next) {
    try {
      const result = await userAdminService.removeRole({
        userId: req.params.userId,
        role: req.params.role,
        actor: req.user,
        meta: extractMeta(req),
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async updateUserStatus(req, res, next) {
    try {
      const { isActive, reason } = req.body;
      const result = await userAdminService.updateUserStatus({
        userId: req.params.userId,
        isActive,
        reason,
        actor: req.user,
        meta: extractMeta(req),
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  // --- Moderation ---
  async listModerationActions(req, res, next) {
    try {
      const { targetType, targetId, action, status, page, limit } = req.query;
      const result = await moderationService.listActions({
        targetType,
        targetId,
        action,
        status,
        page,
        limit,
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async createModerationAction(req, res, next) {
    try {
      const { targetType, targetId, action, reason, notes } = req.body;
      const record = await moderationService.createAction({
        targetType,
        targetId,
        action,
        reason,
        notes,
        actor: req.user,
        authHeader: req.get('authorization'),
        meta: extractMeta(req),
      });
      return res.status(201).json({ moderationAction: record });
    } catch (err) {
      return next(err);
    }
  },

  async resolveModerationAction(req, res, next) {
    try {
      const { status, resolutionNotes } = req.body || {};
      const record = await moderationService.resolveAction({
        id: req.params.id,
        status,
        resolutionNotes,
        actor: req.user,
        meta: extractMeta(req),
      });
      return res.status(200).json({ moderationAction: record });
    } catch (err) {
      return next(err);
    }
  },

  async verifyProvider(req, res, next) {
    try {
      const { reason = 'Provider verified by administrator', notes = null } = req.body || {};
      const record = await moderationService.createAction({
        targetType: 'provider',
        targetId: req.params.userId,
        action: 'verify',
        reason,
        notes,
        actor: req.user,
        authHeader: req.get('authorization'),
        meta: extractMeta(req),
      });
      return res.status(200).json({ moderationAction: record });
    } catch (err) {
      return next(err);
    }
  },

  async moderateApiStatus(req, res, next) {
    try {
      const { action, reason, notes = null } = req.body;
      const record = await moderationService.createAction({
        targetType: 'api',
        targetId: req.params.apiId,
        action,
        reason,
        notes,
        actor: req.user,
        authHeader: req.get('authorization'),
        meta: extractMeta(req),
      });
      return res.status(200).json({ moderationAction: record });
    } catch (err) {
      return next(err);
    }
  },

  // --- Audit Logs ---
  async listAuditLogs(req, res, next) {
    try {
      const { actorId, targetUserId, action, resourceType, from, to, page, limit } = req.query;
      const result = await auditService.listLogs({
        actorId,
        targetUserId,
        action,
        resourceType,
        from,
        to,
        page,
        limit,
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async createAuditLogInternal(req, res, next) {
    try {
      const log = await auditService.record(req.body);
      return res.status(201).json({ auditLog: log });
    } catch (err) {
      return next(err);
    }
  },

  // --- Security Alerts ---
  async listSecurityAlerts(req, res, next) {
    try {
      const { severity, status, targetUserId, page, limit } = req.query;
      const result = await securityService.listAlerts({
        severity,
        status,
        targetUserId,
        page,
        limit,
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async createSecurityAlert(req, res, next) {
    try {
      const alert = await securityService.createAlert(req.body);
      return res.status(201).json({ securityAlert: alert });
    } catch (err) {
      return next(err);
    }
  },

  async updateSecurityAlertStatus(req, res, next) {
    try {
      const { status, resolutionNotes } = req.body;
      const alert = await securityService.updateAlertStatus({
        id: req.params.id,
        status,
        resolutionNotes,
        actor: req.user,
        meta: extractMeta(req),
      });
      return res.status(200).json({ securityAlert: alert });
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = adminController;
