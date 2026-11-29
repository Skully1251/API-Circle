'use strict';

const AppError = require('../utils/AppError');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateUuidParam(paramName = 'id') {
  return (req, _res, next) => {
    const val = req.params[paramName];
    if (!val || !UUID_REGEX.test(val)) {
      return next(new AppError(`Invalid UUID for parameter '${paramName}'`, 400, 'INVALID_UUID'));
    }
    return next();
  };
}

function validateUuidBody(field, { optional = false } = {}) {
  return (req, _res, next) => {
    const val = req.body?.[field];
    if (optional && (val === undefined || val === null || val === '')) {
      return next();
    }
    if (!val || typeof val !== 'string' || !UUID_REGEX.test(val)) {
      return next(new AppError(`Invalid UUID for field '${field}'`, 400, 'VALIDATION_ERROR'));
    }
    return next();
  };
}

function requireFields(fields) {
  return (req, _res, next) => {
    const missing = fields.filter((f) => {
      const val = req.body?.[f];
      return val === undefined || val === null || (typeof val === 'string' && val.trim() === '');
    });

    if (missing.length > 0) {
      return next(
        new AppError(`Missing required field(s): ${missing.join(', ')}`, 400, 'VALIDATION_ERROR')
      );
    }
    return next();
  };
}

function validateKeyName(field = 'name') {
  return (req, _res, next) => {
    const val = req.body?.[field];
    if (val === undefined || val === null) return next();
    if (typeof val !== 'string' || val.trim().length === 0 || val.trim().length > 100) {
      return next(
        new AppError('Key name must be a non-empty string up to 100 characters', 400, 'VALIDATION_ERROR')
      );
    }
    return next();
  };
}

function validateOptionalDate(field = 'expiresAt') {
  return (req, _res, next) => {
    const val = req.body?.[field];
    if (val === undefined || val === null || val === '') return next();
    const parsed = new Date(val);
    if (Number.isNaN(parsed.getTime())) {
      return next(
        new AppError(`Invalid ISO date for '${field}'`, 400, 'VALIDATION_ERROR')
      );
    }
    return next();
  };
}

module.exports = {
  validateUuidParam,
  validateUuidBody,
  requireFields,
  validateKeyName,
  validateOptionalDate,
};
