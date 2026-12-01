'use strict';

const config = require('../config/env');

/**
 * Optional provider secret verification.
 * When `x-require-provider-auth: true` is sent (or ?requireAuth=true),
 * verifies that the API Gateway injected the expected provider credential.
 */
function verifyInjectedProviderAuth(req, res, next) {
  const enforce =
    req.headers['x-require-provider-auth'] === 'true' || req.query.requireAuth === 'true';

  if (!enforce) return next();

  const authHeader = req.headers.authorization || '';
  const apiKeyHeader = req.headers['x-provider-api-key'] || '';
  const expectedBearer = `Bearer ${config.expectedProviderSecret}`;

  if (authHeader === expectedBearer || apiKeyHeader === config.expectedProviderSecret) {
    return next();
  }

  return res.status(401).json({
    error: 'Missing or invalid upstream provider credential',
    code: 'PROVIDER_AUTH_FAILED',
  });
}

module.exports = { verifyInjectedProviderAuth };
