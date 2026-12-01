'use strict';

const kafka = require('../config/kafka');
const config = require('../config/env');
const logger = require('../utils/logger');

/**
 * Builds an ApiInvokedEvent payload for Kafka telemetry.
 */
function buildUsageEvent(req, res, durationMs) {
  return {
    correlationId: req.correlationId || null,
    apiId: req.keyMetadata?.apiId || null,
    apiSlug: req.params?.slug || null,
    version: req.params?.version || null,
    consumerId: req.keyMetadata?.consumerId || null,
    subscriptionId: req.keyMetadata?.subscriptionId || null,
    apiKeyId: req.keyMetadata?.id || null,
    endpointPath: req.proxyPath || req.originalUrl,
    httpMethod: req.method,
    statusCode: res.statusCode,
    durationMs,
    requestBytes: Number(req.headers['content-length'] || 0),
    responseBytes: Number(res.getHeader('content-length') || 0),
    ipAddress: req.ip || req.headers['x-real-ip'] || null,
    userAgent: req.headers['user-agent'] || null,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Step 13: Asynchronous metering.
 * Non-blockingly publishes an ApiInvokedEvent to Kafka topic `api.usage.events`.
 * Fire-and-forget — failures are logged but never block the client response.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {number} durationMs  Total proxy round-trip time in milliseconds
 */
function emitUsageEvent(req, res, durationMs) {
  try {
    const event = buildUsageEvent(req, res, durationMs);
    const partitionKey = event.consumerId || 'unknown';
    // Fire-and-forget — sendEvent never throws
    kafka.sendEvent(config.kafka.usageTopic, partitionKey, event);
  } catch (err) {
    logger.warn('Failed to emit usage event to Kafka', {
      errMessage: err.message,
    });
  }
}

module.exports = { emitUsageEvent, buildUsageEvent };
