'use strict';

const config = require('../config/env');
const ModerationAction = require('../models/ModerationAction');
const auditService = require('./auditService');
const serviceClient = require('../utils/serviceClient');
const rabbitmq = require('../utils/rabbitmq');
const AppError = require('../utils/AppError');

const VALID_TARGET_TYPES = new Set(['user', 'provider', 'api', 'organization', 'api_key']);
const VALID_ACTIONS = new Set([
  'suspend',
  'unsuspend',
  'ban',
  'unban',
  'approve',
  'reject',
  'flag',
  'verify',
  'revoke',
]);

async function executeDownstreamModeration({ targetType, targetId, action, authHeader }) {
  const headers = authHeader ? { Authorization: authHeader } : {};

  if (targetType === 'user' && (action === 'suspend' || action === 'ban')) {
    await serviceClient.requestService(config.services.authUrl, `/api/v1/internal/users/${targetId}/status`, {
      method: 'PATCH',
      body: { isActive: false },
    });
  } else if (targetType === 'user' && (action === 'unsuspend' || action === 'unban')) {
    await serviceClient.requestService(config.services.authUrl, `/api/v1/internal/users/${targetId}/status`, {
      method: 'PATCH',
      body: { isActive: true },
    });
  } else if (targetType === 'provider' && action === 'verify') {
    await serviceClient.requestService(
      config.services.userUrl,
      `/api/v1/users/${targetId}/provider-profile/verify`,
      { method: 'POST', headers }
    );
  } else if (targetType === 'api' && (action === 'approve' || action === 'reject' || action === 'suspend')) {
    const status = action === 'approve' ? 'published' : 'deprecated';
    await serviceClient.requestService(config.services.catalogUrl, `/api/v1/apis/${targetId}`, {
      method: 'PUT',
      headers,
      body: { status },
    });
  } else if (targetType === 'api_key' && action === 'revoke') {
    await serviceClient.requestService(config.services.apiKeyUrl, `/api/v1/api-keys/${targetId}`, {
      method: 'DELETE',
      headers,
    });
  }
}

const moderationService = {
  async listActions({ targetType, targetId, action, status, page = 1, limit = 50 } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const safePage = Math.max(Number(page) || 1, 1);
    const offset = (safePage - 1) * safeLimit;

    const [actions, total] = await Promise.all([
      ModerationAction.findAll({ targetType, targetId, action, status, limit: safeLimit, offset }),
      ModerationAction.countAll({ targetType, targetId, action, status }),
    ]);

    return {
      actions,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.ceil(total / safeLimit),
      },
    };
  },

  async createAction({
    targetType,
    targetId,
    action,
    reason,
    notes = null,
    actor,
    authHeader = null,
    meta = {},
  }) {
    if (!VALID_TARGET_TYPES.has(targetType)) {
      throw new AppError(
        `Invalid targetType. Allowed: ${[...VALID_TARGET_TYPES].join(', ')}`,
        400,
        'VALIDATION_ERROR'
      );
    }
    if (!VALID_ACTIONS.has(action)) {
      throw new AppError(
        `Invalid action. Allowed: ${[...VALID_ACTIONS].join(', ')}`,
        400,
        'VALIDATION_ERROR'
      );
    }

    await executeDownstreamModeration({ targetType, targetId, action, authHeader });

    const moderationRecord = await ModerationAction.create({
      targetType,
      targetId,
      action,
      reason,
      notes,
      moderatorId: actor.id,
      status: action === 'verify' || action === 'approve' ? 'resolved' : 'active',
    });

    await auditService.record({
      actorId: actor.id,
      actorEmail: actor.email,
      action: `moderation.${targetType}.${action}`,
      resourceType: targetType,
      resourceId: targetId,
      targetUserId: targetType === 'user' || targetType === 'provider' ? targetId : null,
      details: { moderationId: moderationRecord.id, reason, notes },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    if (targetType === 'user' || targetType === 'provider') {
      await rabbitmq.publishNotification({
        type: `moderation.${action}`,
        userId: targetId,
        channel: 'email',
        data: { targetType, action, reason },
      });
    }

    return moderationRecord;
  },

  async resolveAction({ id, status = 'resolved', resolutionNotes = null, actor, meta = {} }) {
    if (!['resolved', 'revoked'].includes(status)) {
      throw new AppError("Status must be 'resolved' or 'revoked'", 400, 'VALIDATION_ERROR');
    }

    const existing = await ModerationAction.findById(id);
    if (!existing) {
      throw new AppError('Moderation action not found', 404, 'NOT_FOUND');
    }

    const updated = await ModerationAction.resolve(id, {
      status,
      resolvedBy: actor.id,
      resolutionNotes,
    });

    await auditService.record({
      actorId: actor.id,
      actorEmail: actor.email,
      action: `moderation.${status}`,
      resourceType: existing.target_type,
      resourceId: existing.target_id,
      targetUserId:
        existing.target_type === 'user' || existing.target_type === 'provider'
          ? existing.target_id
          : null,
      details: { moderationId: id, resolutionNotes },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  },
};

module.exports = moderationService;
