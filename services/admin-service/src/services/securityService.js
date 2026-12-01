'use strict';

const SecurityAlert = require('../models/SecurityAlert');
const auditService = require('./auditService');
const AppError = require('../utils/AppError');

const VALID_SEVERITIES = new Set(['low', 'medium', 'high', 'critical']);

const securityService = {
  async listAlerts({ severity, status, targetUserId, page = 1, limit = 50 } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const safePage = Math.max(Number(page) || 1, 1);
    const offset = (safePage - 1) * safeLimit;

    const [alerts, total] = await Promise.all([
      SecurityAlert.findAll({ severity, status, targetUserId, limit: safeLimit, offset }),
      SecurityAlert.countAll({ severity, status, targetUserId }),
    ]);

    return {
      alerts,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.ceil(total / safeLimit),
      },
    };
  },

  async createAlert({
    alertType,
    severity = 'medium',
    title,
    description = null,
    targetUserId = null,
    sourceService = null,
    details = {},
  }) {
    if (!VALID_SEVERITIES.has(severity)) {
      throw new AppError(
        `Invalid severity. Allowed: ${[...VALID_SEVERITIES].join(', ')}`,
        400,
        'VALIDATION_ERROR'
      );
    }

    return SecurityAlert.create({
      alertType,
      severity,
      title,
      description,
      targetUserId,
      sourceService,
      details,
    });
  },

  async updateAlertStatus({ id, status, resolutionNotes = null, actor, meta = {} }) {
    if (!['acknowledged', 'resolved'].includes(status)) {
      throw new AppError("Status must be 'acknowledged' or 'resolved'", 400, 'VALIDATION_ERROR');
    }

    const existing = await SecurityAlert.findById(id);
    if (!existing) {
      throw new AppError('Security alert not found', 404, 'NOT_FOUND');
    }

    const updated = await SecurityAlert.updateStatus(id, {
      status,
      actorId: actor.id,
      resolutionNotes,
    });

    await auditService.record({
      actorId: actor.id,
      actorEmail: actor.email,
      action: `security_alert.${status}`,
      resourceType: 'security_alert',
      resourceId: id,
      targetUserId: existing.target_user_id,
      details: { alertType: existing.alert_type, severity: existing.severity, resolutionNotes },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  },
};

module.exports = securityService;
