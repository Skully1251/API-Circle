'use strict';

const AppError = require('../utils/AppError');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const ALLOWED_BILLING_CYCLES = new Set(['monthly', 'yearly']);
const ALLOWED_SUB_STATUSES = new Set(['active', 'paused', 'cancelled', 'expired', 'suspended']);

function isUuid(val) {
  return typeof val === 'string' && UUID_REGEX.test(val);
}

function validateUuidParam(paramName = 'id') {
  return (req, _res, next) => {
    const val = req.params[paramName];
    if (!isUuid(val)) {
      return next(new AppError(`Invalid UUID for parameter '${paramName}'`, 400, 'INVALID_UUID'));
    }
    return next();
  };
}

function validateUuidBody(fieldName) {
  return (req, _res, next) => {
    const val = req.body?.[fieldName];
    if (val === undefined || val === null) return next();
    if (!isUuid(val)) {
      return next(new AppError(`Invalid UUID for field '${fieldName}'`, 400, 'INVALID_UUID'));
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

function validateSlug(field = 'slug') {
  return (req, _res, next) => {
    const val = req.body?.[field];
    if (val === undefined) return next();
    if (typeof val !== 'string' || val.length < 2 || val.length > 100 || !SLUG_REGEX.test(val)) {
      return next(
        new AppError(
          'Slug must be 2-100 lowercase alphanumeric characters with single hyphens',
          400,
          'INVALID_SLUG'
        )
      );
    }
    return next();
  };
}

function validateEnum(field, allowedSet, code = 'VALIDATION_ERROR') {
  return (req, _res, next) => {
    const val = req.body?.[field];
    if (val === undefined || val === null) return next();
    const normalized = typeof val === 'string' ? val.trim() : val;
    if (!allowedSet.has(normalized)) {
      return next(
        new AppError(
          `Field '${field}' must be one of: ${Array.from(allowedSet).join(', ')}`,
          400,
          code
        )
      );
    }
    req.body[field] = normalized;
    return next();
  };
}

function validatePlanPayload(req, _res, next) {
  const numericFields = [
    'priceMonthly',
    'priceYearly',
    'requestLimitDaily',
    'requestLimitMonthly',
    'rateLimitPerSecond',
    'rateLimitPerMinute',
    'sortOrder',
  ];

  for (const field of numericFields) {
    const val = req.body?.[field];
    if (val === undefined || val === null) continue;
    if (typeof val !== 'number' || Number.isNaN(val) || val < 0) {
      return next(new AppError(`Field '${field}' must be a non-negative number`, 400, 'VALIDATION_ERROR'));
    }
  }

  if (req.body?.features !== undefined && !Array.isArray(req.body.features)) {
    return next(new AppError("Field 'features' must be an array", 400, 'VALIDATION_ERROR'));
  }

  if (req.body?.currency !== undefined) {
    if (typeof req.body.currency !== 'string' || req.body.currency.trim().length !== 3) {
      return next(new AppError("Field 'currency' must be a 3-letter ISO currency code", 400, 'VALIDATION_ERROR'));
    }
    req.body.currency = req.body.currency.trim().toUpperCase();
  }

  return next();
}

module.exports = {
  isUuid,
  validateUuidParam,
  validateUuidBody,
  requireFields,
  validateSlug,
  validateEnum,
  validatePlanPayload,
  ALLOWED_BILLING_CYCLES,
  ALLOWED_SUB_STATUSES,
};
