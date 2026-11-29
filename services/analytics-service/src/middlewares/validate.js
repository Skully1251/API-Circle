'use strict';

const AppError = require('../utils/AppError');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validateUuidParam(paramName) {
  return (req, _res, next) => {
    const value = req.params[paramName];
    if (!value || !UUID_REGEX.test(value)) {
      return next(new AppError(`Invalid UUID parameter: ${paramName}`, 400, 'VALIDATION_ERROR'));
    }
    return next();
  };
}

module.exports = {
  validateUuidParam,
};
