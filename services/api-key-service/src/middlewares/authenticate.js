'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { authRedis, KEYS } = require('../config/redis');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

/**
 * Verifies Bearer JWT access token issued by auth-service and checks Redis blacklist.
 * Attaches `req.user` on success.
 */
async function authenticate(req, _res, next) {
  try {
    const authHeader = req.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authorization Bearer token is required', 401, 'UNAUTHORIZED');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError('Authorization Bearer token is required', 401, 'UNAUTHORIZED');
    }

    let payload;
    try {
      payload = jwt.verify(token, config.jwt.secret, {
        issuer: config.jwt.issuer,
      });
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        throw new AppError('Access token has expired', 401, 'TOKEN_EXPIRED');
      }
      throw new AppError('Invalid access token', 401, 'INVALID_TOKEN');
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    try {
      const isBlacklisted = await authRedis.get(KEYS.authBlacklist(tokenHash));
      if (isBlacklisted) {
        throw new AppError('Access token has been revoked', 401, 'TOKEN_REVOKED');
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      logger.warn('Redis blacklist check failed (failing open)', { errMessage: err.message });
    }

    req.user = {
      id: payload.sub,
      email: payload.email,
      roles: Array.isArray(payload.roles) ? payload.roles : [],
    };
    return next();
  } catch (err) {
    if (err instanceof AppError) {
      return next(err);
    }
    return next(new AppError('Invalid or expired access token', 401, 'INVALID_TOKEN'));
  }
}

/**
 * Ensures the authenticated user is either the resource owner (:consumerId / :id) or an admin.
 */
function requireSelfOrAdmin(paramName = 'consumerId') {
  return (req, _res, next) => {
    const targetId = req.params[paramName];
    const isAdmin = req.user?.roles?.includes('admin');
    if (req.user?.id === targetId || isAdmin) {
      return next();
    }
    return next(new AppError('You do not have permission to access this resource', 403, 'FORBIDDEN'));
  };
}

module.exports = {
  authenticate,
  requireSelfOrAdmin,
};
