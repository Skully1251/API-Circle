'use strict';

const config = require('../config/env');
const serviceClient = require('../utils/serviceClient');
const rabbitmq = require('../utils/rabbitmq');
const auditService = require('./auditService');
const AppError = require('../utils/AppError');

const ASSIGNABLE_ROLES = new Set(['consumer', 'provider']);

const userAdminService = {
  /**
   * List users from auth-service with optional filters.
   */
  async listUsers({ search, role, isActive, page, limit } = {}) {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (role) params.set('role', role);
    if (isActive !== undefined) params.set('isActive', String(isActive));
    if (page) params.set('page', String(page));
    if (limit) params.set('limit', String(limit));

    const qs = params.toString();
    return serviceClient.requestService(
      config.services.authUrl,
      `/api/v1/internal/users${qs ? `?${qs}` : ''}`
    );
  },

  /**
   * Get user details + roles from auth-service.
   */
  async getUser(userId) {
    return serviceClient.requestService(config.services.authUrl, `/api/v1/internal/users/${userId}`);
  },

  /**
   * Add a role ('consumer' or 'provider') to a user if they do not already have it.
   */
  async addRole({ userId, role, actor, meta = {} }) {
    if (!ASSIGNABLE_ROLES.has(role)) {
      throw new AppError(
        'Invalid role. Admin can only assign consumer or provider roles',
        400,
        'INVALID_ROLE'
      );
    }

    const result = await serviceClient.requestService(
      config.services.authUrl,
      `/api/v1/internal/users/${userId}/roles`,
      {
        method: 'POST',
        body: { role, assignedBy: actor.id },
      }
    );

    await auditService.record({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'user.role.add',
      resourceType: 'user',
      resourceId: userId,
      targetUserId: userId,
      details: { role, rolesAfter: result.roles },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await rabbitmq.publishNotification({
      type: 'user.role.added',
      userId,
      channel: 'in_app',
      data: { role, roles: result.roles },
    });

    return result;
  },

  /**
   * Remove a role ('consumer' or 'provider') from a user unless it is their only role.
   */
  async removeRole({ userId, role, actor, meta = {} }) {
    if (!ASSIGNABLE_ROLES.has(role)) {
      throw new AppError(
        'Invalid role. Admin can only remove consumer or provider roles',
        400,
        'INVALID_ROLE'
      );
    }

    const result = await serviceClient.requestService(
      config.services.authUrl,
      `/api/v1/internal/users/${userId}/roles/${encodeURIComponent(role)}`,
      { method: 'DELETE' }
    );

    await auditService.record({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'user.role.remove',
      resourceType: 'user',
      resourceId: userId,
      targetUserId: userId,
      details: { role, rolesAfter: result.roles },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await rabbitmq.publishNotification({
      type: 'user.role.removed',
      userId,
      channel: 'in_app',
      data: { role, roles: result.roles },
    });

    return result;
  },

  /**
   * Activate or suspend a user account.
   */
  async updateUserStatus({ userId, isActive, reason = null, actor, meta = {} }) {
    if (typeof isActive !== 'boolean') {
      throw new AppError('isActive must be a boolean', 400, 'VALIDATION_ERROR');
    }

    const result = await serviceClient.requestService(
      config.services.authUrl,
      `/api/v1/internal/users/${userId}/status`,
      {
        method: 'PATCH',
        body: { isActive },
      }
    );

    await auditService.record({
      actorId: actor.id,
      actorEmail: actor.email,
      action: isActive ? 'user.activate' : 'user.suspend',
      resourceType: 'user',
      resourceId: userId,
      targetUserId: userId,
      details: { isActive, reason },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await rabbitmq.publishNotification({
      type: isActive ? 'user.activated' : 'user.suspended',
      userId,
      channel: 'email',
      data: { isActive, reason },
    });

    return result;
  },
};

module.exports = userAdminService;
