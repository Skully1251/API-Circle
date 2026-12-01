'use strict';

const config = require('../config/env');
const { redis, KEYS } = require('../config/redis');
const PlatformSetting = require('../models/PlatformSetting');
const AuditLog = require('../models/AuditLog');
const ModerationAction = require('../models/ModerationAction');
const SecurityAlert = require('../models/SecurityAlert');
const auditService = require('./auditService');
const serviceClient = require('../utils/serviceClient');
const logger = require('../utils/logger');

const platformService = {
  /**
   * Get all platform settings (with Redis cache).
   */
  async getSettings() {
    const cacheKey = KEYS.platformSettings();
    try {
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached);
    } catch (err) {
      logger.warn('Redis settings cache read failed', { errMessage: err.message });
    }

    const settings = await PlatformSetting.findAll();

    try {
      await redis.set(cacheKey, JSON.stringify(settings), 'EX', KEYS.PLATFORM_SETTINGS_TTL);
    } catch (err) {
      logger.warn('Redis settings cache write failed', { errMessage: err.message });
    }

    return settings;
  },

  /**
   * Upsert a platform setting, invalidate Redis cache, and record audit log.
   */
  async updateSetting({ key, value, description = null, actor, meta = {} }) {
    const setting = await PlatformSetting.upsert({
      key,
      value,
      description,
      updatedBy: actor.id,
    });

    try {
      await redis.del(KEYS.platformSettings());
    } catch (err) {
      logger.warn('Redis settings cache invalidation failed', { errMessage: err.message });
    }

    await auditService.record({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'platform.setting.update',
      resourceType: 'platform_setting',
      resourceId: setting.id,
      details: { key, value },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return setting;
  },

  /**
   * Aggregate platform administration overview (with short Redis cache).
   */
  async getOverview({ authHeader = null } = {}) {
    const cacheKey = KEYS.platformOverview();
    try {
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached);
    } catch (err) {
      logger.warn('Redis overview cache read failed', { errMessage: err.message });
    }

    const [activeModerations, openAlerts, totalAuditLogs, usersRes, analyticsRes] =
      await Promise.all([
        ModerationAction.countAll({ status: 'active' }),
        SecurityAlert.countAll({ status: 'open' }),
        AuditLog.countAll(),
        serviceClient.requestService(config.services.authUrl, '/api/v1/internal/users?limit=1').catch(
          () => null
        ),
        serviceClient.requestService(config.services.analyticsUrl, '/api/v1/analytics/overview', {
          headers: authHeader ? { Authorization: authHeader } : {},
        }).catch(() => null),
      ]);

    const overview = {
      totalUsers: usersRes?.pagination?.total ?? null,
      activeModerations,
      openSecurityAlerts: openAlerts,
      totalAuditLogs,
      analytics: analyticsRes || null,
      generatedAt: new Date().toISOString(),
    };

    try {
      await redis.set(cacheKey, JSON.stringify(overview), 'EX', KEYS.PLATFORM_OVERVIEW_TTL);
    } catch (err) {
      logger.warn('Redis overview cache write failed', { errMessage: err.message });
    }

    return overview;
  },
};

module.exports = platformService;
