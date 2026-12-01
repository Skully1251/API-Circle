'use strict';

const AuditLog = require('../models/AuditLog');
const rabbitmq = require('../utils/rabbitmq');

const auditService = {
  /**
   * Persist an audit log entry and publish it to RabbitMQ `admin.audit`.
   */
  async record(entry) {
    const log = await AuditLog.create(entry);
    await rabbitmq.publishAuditEvent({
      id: log.id,
      actorId: log.actor_id,
      action: log.action,
      resourceType: log.resource_type,
      resourceId: log.resource_id,
      targetUserId: log.target_user_id,
      status: log.status,
      createdAt: log.created_at,
    });
    return log;
  },

  /**
   * List audit logs with filtering and pagination.
   */
  async listLogs({ actorId, targetUserId, action, resourceType, from, to, page = 1, limit = 50 } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const safePage = Math.max(Number(page) || 1, 1);
    const offset = (safePage - 1) * safeLimit;

    const [logs, total] = await Promise.all([
      AuditLog.findAll({ actorId, targetUserId, action, resourceType, from, to, limit: safeLimit, offset }),
      AuditLog.countAll({ actorId, targetUserId, action, resourceType, from, to }),
    ]);

    return {
      logs,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.ceil(total / safeLimit),
      },
    };
  },
};

module.exports = auditService;
