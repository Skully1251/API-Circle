'use strict';

const { resolveRoute, proxyToUpstream } = require('../services/proxyService');
const { emitUsageEvent } = require('../services/telemetryService');
const AppError = require('../utils/AppError');

/**
 * Data Plane proxy controller (Steps 10–13).
 *
 * 10. Resolves provider backend route + decrypted auth config from Redis.
 * 11. Forwards request to provider backend with injected credentials.
 * 12. Streams provider response back to client with X-RateLimit-* headers.
 * 13. Asynchronously publishes an ApiInvokedEvent to Kafka.
 */
async function handleDataPlaneProxy(req, res, next) {
  const startTime = Date.now();
  const { slug, version } = req.params;

  try {
    // Step 10 — provider resolution from Redis
    const routeConfig = await resolveRoute(slug, version);
    if (!routeConfig) {
      return next(
        new AppError(
          `API '${slug}' version '${version}' not found`,
          404,
          'ROUTE_NOT_FOUND'
        )
      );
    }

    if (routeConfig.status !== 'published') {
      return next(
        new AppError(`API '${slug}' is not published`, 404, 'API_NOT_PUBLISHED')
      );
    }

    // Verify the API key is authorised for this specific API
    if (
      req.keyMetadata &&
      routeConfig.apiId &&
      req.keyMetadata.apiId !== routeConfig.apiId
    ) {
      return next(
        new AppError(
          'API key is not authorized for this API',
          403,
          'API_MISMATCH'
        )
      );
    }

    // Extract the downstream path (everything after /:slug/:version)
    const basePath = `/${slug}/${version}`;
    const rawPath = req.originalUrl.split('?')[0];
    req.proxyPath = rawPath.startsWith(basePath)
      ? rawPath.slice(basePath.length) || '/'
      : '/';
    if (!req.proxyPath.startsWith('/')) req.proxyPath = '/' + req.proxyPath;

    // Steps 11–12 — forward to upstream and stream response
    await proxyToUpstream(req, res, routeConfig);

    // Step 13 — asynchronous telemetry emission (fire-and-forget)
    const durationMs = Date.now() - startTime;
    emitUsageEvent(req, res, durationMs);
  } catch (err) {
    const durationMs = Date.now() - startTime;
    // Still emit telemetry for failed requests
    if (req.keyMetadata) {
      emitUsageEvent(req, res, durationMs);
    }
    next(err);
  }
}

module.exports = { handleDataPlaneProxy };
