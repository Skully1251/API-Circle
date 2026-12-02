'use strict';

const http = require('node:http');
const https = require('node:https');
const { redis, KEYS } = require('../config/redis');
const config = require('../config/env');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

// ─── Keep-Alive connection pools ───
const httpAgent = new http.Agent({
  keepAlive: true,
  maxSockets: 256,
  timeout: 60000,
});
const httpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 256,
  timeout: 60000,
});

// Headers that must NOT be forwarded to upstream / backend services
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'x-api-circle-key',
  'x-api-key',
]);

// ─────────────────────────────────────────────
// Data Plane helpers
// ─────────────────────────────────────────────

/**
 * Step 10: Resolves the upstream provider route from Redis cache.
 * Key pattern: catalog:route:{slug}:{version}
 */
async function resolveRoute(slug, version) {
  const key = KEYS.route(slug, version);
  try {
    const cached = await redis.get(key);
    if (cached) return JSON.parse(cached);
  } catch (err) {
    logger.error('Failed to resolve route from Redis', {
      slug,
      version,
      errMessage: err.message,
    });
  }

  if (config.nodeEnv !== 'test' && config.services?.catalog) {
    try {
      const url = `${config.services.catalog}/api/v1/internal/routes/${encodeURIComponent(slug)}/${encodeURIComponent(version)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
      if (res.ok) {
        return await res.json();
      }
    } catch (err) {
      logger.warn('Fallback route resolution via catalog service failed', {
        slug,
        version,
        errMessage: err.message,
      });
    }
  }

  return null;
}

/**
 * Injects provider credentials into the outgoing upstream request.
 * Supports bearer, basic, api_key (header), and query_param auth types.
 */
function injectProviderAuth(upstreamOptions, routeConfig) {
  const { authType, secret, authConfig } = routeConfig;
  if (!authType || authType === 'none' || !secret) return;

  switch (authType) {
    case 'bearer':
      upstreamOptions.headers['Authorization'] = `Bearer ${secret}`;
      break;

    case 'basic': {
      const username = authConfig?.username || '';
      const password = secret;
      const encoded = Buffer.from(`${username}:${password}`).toString('base64');
      upstreamOptions.headers['Authorization'] = `Basic ${encoded}`;
      break;
    }

    case 'api_key': {
      const headerName = authConfig?.headerName || 'x-api-key';
      upstreamOptions.headers[headerName] = secret;
      break;
    }

    case 'query_param': {
      const paramName = authConfig?.paramName || 'api_key';
      const separator = upstreamOptions.path.includes('?') ? '&' : '?';
      upstreamOptions.path += `${separator}${encodeURIComponent(paramName)}=${encodeURIComponent(secret)}`;
      break;
    }

    default:
      logger.warn('Unknown provider auth type', { authType });
  }
}

/**
 * Steps 11–12: Streams a proxied request to the upstream provider API
 * and pipes the response back to the original client.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {object} routeConfig  Resolved route from Redis
 * @returns {Promise<number>}   Upstream HTTP status code
 */
function proxyToUpstream(req, res, routeConfig) {
  return new Promise((resolve, reject) => {
    const { targetBaseUrl, timeoutMs } = routeConfig;
    const proxyPath = req.proxyPath || '';
    const queryString = req.originalUrl.includes('?')
      ? req.originalUrl.slice(req.originalUrl.indexOf('?'))
      : '';

    let targetUrl;
    try {
      const normalizedBase = targetBaseUrl.replace(/\/+$/, '');
      const normalizedPath = proxyPath
        ? (proxyPath.startsWith('/') ? proxyPath : `/${proxyPath}`)
        : '';
      targetUrl = new URL(`${normalizedBase}${normalizedPath}${queryString}`);
    } catch {
      return reject(new AppError('Invalid upstream URL', 502, 'UPSTREAM_URL_INVALID'));
    }

    const isHttps = targetUrl.protocol === 'https:';
    const transport = isHttps ? https : http;
    const agent = isHttps ? httpsAgent : httpAgent;

    // Build forwarded headers — strip hop-by-hop and gateway-specific keys
    const forwardedHeaders = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (!HOP_BY_HOP.has(key.toLowerCase())) {
        forwardedHeaders[key] = value;
      }
    }
    forwardedHeaders['host'] = targetUrl.host;
    if (req.correlationId) {
      forwardedHeaders['x-correlation-id'] = req.correlationId;
    }

    const upstreamOptions = {
      hostname: targetUrl.hostname,
      port: targetUrl.port || (isHttps ? 443 : 80),
      path: targetUrl.pathname + targetUrl.search,
      method: req.method,
      headers: forwardedHeaders,
      agent,
      timeout: timeoutMs || config.defaults.upstreamTimeoutMs,
    };

    // Inject provider credentials (Step 11)
    injectProviderAuth(upstreamOptions, routeConfig);

    const proxyReq = transport.request(upstreamOptions, (proxyRes) => {
      // Forward upstream status code
      res.statusCode = proxyRes.statusCode;

      // Forward response headers (strip hop-by-hop)
      for (const [key, value] of Object.entries(proxyRes.headers)) {
        if (!HOP_BY_HOP.has(key.toLowerCase())) {
          res.setHeader(key, value);
        }
      }

      // Step 12 — stream provider response back to client
      proxyRes.pipe(res);
      proxyRes.on('end', () => resolve(proxyRes.statusCode));
      proxyRes.on('error', (err) => {
        logger.error('Upstream response stream error', { errMessage: err.message });
        reject(new AppError('Upstream response error', 502, 'UPSTREAM_ERROR'));
      });
    });

    proxyReq.on('timeout', () => {
      proxyReq.destroy();
      reject(new AppError('Upstream request timed out', 504, 'UPSTREAM_TIMEOUT'));
    });

    proxyReq.on('error', (err) => {
      logger.error('Upstream connection error', {
        errMessage: err.message,
        target: `${targetUrl.hostname}:${targetUrl.port}`,
      });
      reject(new AppError('Upstream service unavailable', 502, 'UPSTREAM_UNAVAILABLE'));
    });

    // Pipe request body to upstream (raw stream — no body parsing on data plane)
    req.pipe(proxyReq);
  });
}

// ─────────────────────────────────────────────
// Control Plane helper
// ─────────────────────────────────────────────

/**
 * Simple reverse proxy to an internal control-plane microservice.
 * Used for /api/v1/auth/*, /api/v1/users/*, etc.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {string} targetBaseUrl  Backend service URL (e.g. http://auth-service:3001)
 */
function proxyToService(req, res, targetBaseUrl) {
  return new Promise((resolve, reject) => {
    const targetUrl = new URL(req.originalUrl, targetBaseUrl);

    const forwardedHeaders = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (key.toLowerCase() !== 'host') {
        forwardedHeaders[key] = value;
      }
    }
    forwardedHeaders['host'] = targetUrl.host;
    if (req.correlationId) {
      forwardedHeaders['x-correlation-id'] = req.correlationId;
    }

    const options = {
      hostname: targetUrl.hostname,
      port: targetUrl.port,
      path: targetUrl.pathname + targetUrl.search,
      method: req.method,
      headers: forwardedHeaders,
      agent: httpAgent,
      timeout: config.defaults.upstreamTimeoutMs,
    };

    const proxyReq = http.request(options, (proxyRes) => {
      res.statusCode = proxyRes.statusCode;
      for (const [key, value] of Object.entries(proxyRes.headers)) {
        if (!HOP_BY_HOP.has(key.toLowerCase())) {
          res.setHeader(key, value);
        }
      }
      proxyRes.pipe(res);
      proxyRes.on('end', () => resolve());
      proxyRes.on('error', () => {
        reject(new AppError('Service response error', 502, 'SERVICE_ERROR'));
      });
    });

    proxyReq.on('timeout', () => {
      proxyReq.destroy();
      reject(new AppError('Service request timed out', 504, 'SERVICE_TIMEOUT'));
    });

    proxyReq.on('error', (err) => {
      reject(
        new AppError(
          `Service unavailable: ${targetUrl.hostname}`,
          502,
          'SERVICE_UNAVAILABLE'
        )
      );
    });

    // Pipe the raw request body through (no body parsing needed)
    req.pipe(proxyReq);
  });
}

module.exports = { resolveRoute, proxyToUpstream, proxyToService };
