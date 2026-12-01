'use strict';

const logger = require('../utils/logger');

/**
 * Centralized Express error handler.
 * Returns structured JSON errors; never exposes stack traces to consumers.
 */
function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || 500;
  const code = err.code || 'INTERNAL_ERROR';
  const message = err.isOperational ? err.message : 'Internal server error';

  if (statusCode >= 500) {
    logger.error(err.message, {
      code,
      statusCode,
      correlationId: req.correlationId,
      path: req.originalUrl,
      method: req.method,
    });
  }

  res.status(statusCode).json({ error: message, code });
}

module.exports = errorHandler;
