'use strict';

const AppError = require('../utils/AppError');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateUuidParam(paramName = 'id') {
  return (req, _res, next) => {
    const val = req.params?.[paramName];
    if (!val || !UUID_REGEX.test(val)) {
      return next(new AppError(`Invalid UUID parameter: ${paramName}`, 400, 'INVALID_UUID'));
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

function validateEmail(req, _res, next) {
  const { email } = req.body;
  if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    return next(new AppError('Please provide a valid email address', 400, 'INVALID_EMAIL'));
  }
  req.body.email = email.trim().toLowerCase();
  return next();
}

function validatePassword(field = 'password') {
  return (req, _res, next) => {
    const password = req.body?.[field];
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return next(
        new AppError('Password must be between 8 and 128 characters', 400, 'WEAK_PASSWORD')
      );
    }
    return next();
  };
}

module.exports = {
  requireFields,
  validateEmail,
  validatePassword,
  validateUuidParam,
};
