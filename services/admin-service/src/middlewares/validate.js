'use strict';

const AppError = require('../utils/AppError');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function validateUuidParam(paramName = 'id') {
  return (req, _res, next) => {
    const val = req.params?.[paramName];
    if (!val || !UUID_REGEX.test(val)) {
      return next(new AppError(`Invalid UUID parameter: ${paramName}`, 400, 'INVALID_UUID'));
    }
    return next();
  };
}

module.exports = {
  requireFields,
  validateUuidParam,
};
