'use strict';

const AppError = require('../utils/AppError');

/**
 * Step 4: Extracts API key from request headers.
 * Accepts x-api-circle-key (primary) or x-api-key (fallback).
 */
function extractCredential(req, _res, next) {
  const apiKey =
    req.headers['x-api-circle-key'] || req.headers['x-api-key'];

  if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length === 0) {
    return next(
      new AppError(
        'API key is required. Provide via x-api-circle-key or x-api-key header.',
        401,
        'API_KEY_MISSING'
      )
    );
  }

  req.apiKey = apiKey.trim();
  next();
}

module.exports = extractCredential;
