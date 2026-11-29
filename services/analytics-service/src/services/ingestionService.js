'use strict';

const { getClient } = require('../config/db');
const { redis, KEYS } = require('../config/redis');
const UsageEvent = require('../models/UsageEvent');
const HourlyMetrics = require('../models/HourlyMetrics');
const logger = require('../utils/logger');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function optionalUuid(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : null;
}

/**
 * Validates and normalizes an incoming ApiInvokedEvent payload from Kafka or internal API.
 * Returns null if required fields (consumerId, statusCode) are missing or invalid.
 */
function normalizeEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const consumerId = optionalUuid(raw.consumerId || raw.consumer_id);
  const statusCode = Number(raw.statusCode ?? raw.status_code);
  if (!consumerId || !Number.isInteger(statusCode) || statusCode < 100 || statusCode > 599) {
    return null;
  }

  const rawDuration = Number(raw.durationMs ?? raw.duration_ms ?? raw.latencyMs ?? 0);
  const durationMs = Number.isFinite(rawDuration) && rawDuration >= 0 ? Math.round(rawDuration) : 0;

  const rawReqBytes = Number(raw.requestBytes ?? raw.request_bytes ?? 0);
  const rawResBytes = Number(raw.responseBytes ?? raw.response_bytes ?? 0);

  const parsedDate = raw.timestamp || raw.occurredAt || raw.occurred_at;
  const occurredAtDate = parsedDate ? new Date(parsedDate) : new Date();
  const occurredAt = Number.isNaN(occurredAtDate.getTime())
    ? new Date().toISOString()
    : occurredAtDate.toISOString();

  return {
    correlationId: raw.correlationId || raw.correlation_id ? String(raw.correlationId || raw.correlation_id).slice(0, 128) : null,
    apiId: optionalUuid(raw.apiId || raw.api_id),
    apiSlug: String(raw.apiSlug || raw.api_slug || '').slice(0, 150),
    apiVersion: String(raw.version || raw.apiVersion || raw.api_version || '').slice(0, 50),
    consumerId,
    subscriptionId: optionalUuid(raw.subscriptionId || raw.subscription_id),
    apiKeyId: optionalUuid(raw.apiKeyId || raw.api_key_id),
    endpointPath: String(raw.endpointPath || raw.endpoint_path || raw.path || '/').slice(0, 500),
    httpMethod: String(raw.httpMethod || raw.http_method || raw.method || 'GET').toUpperCase().slice(0, 16),
    statusCode,
    durationMs,
    requestBytes: Number.isFinite(rawReqBytes) && rawReqBytes >= 0 ? Math.round(rawReqBytes) : 0,
    responseBytes: Number.isFinite(rawResBytes) && rawResBytes >= 0 ? Math.round(rawResBytes) : 0,
    ipAddress: raw.ipAddress || raw.ip_address ? String(raw.ipAddress || raw.ip_address).slice(0, 64) : null,
    userAgent: raw.userAgent || raw.user_agent ? String(raw.userAgent || raw.user_agent).slice(0, 512) : null,
    isError: statusCode >= 400,
    occurredAt,
  };
}

/**
 * Updates real-time Redis counters for ingested events without blocking the pipeline.
 */
async function updateRealtimeCounters(events) {
  try {
    const apiTotals = new Map();
    const apiErrors = new Map();
    const consumerTotals = new Map();

    for (const ev of events) {
      if (ev.apiId) {
        apiTotals.set(ev.apiId, (apiTotals.get(ev.apiId) || 0) + 1);
        if (ev.isError) {
          apiErrors.set(ev.apiId, (apiErrors.get(ev.apiId) || 0) + 1);
        }
      }
      consumerTotals.set(ev.consumerId, (consumerTotals.get(ev.consumerId) || 0) + 1);
    }

    const pipeline = redis.pipeline();
    for (const [apiId, count] of apiTotals.entries()) {
      const key = KEYS.realtimeApiRequests(apiId);
      pipeline.incrby(key, count);
      pipeline.expire(key, KEYS.REALTIME_TTL);
    }
    for (const [apiId, count] of apiErrors.entries()) {
      const key = KEYS.realtimeApiErrors(apiId);
      pipeline.incrby(key, count);
      pipeline.expire(key, KEYS.REALTIME_TTL);
    }
    for (const [consumerId, count] of consumerTotals.entries()) {
      const key = KEYS.realtimeConsumerRequests(consumerId);
      pipeline.incrby(key, count);
      pipeline.expire(key, KEYS.REALTIME_TTL);
    }
    await pipeline.exec();
  } catch (err) {
    logger.warn('Failed to update Redis real-time analytics counters', { errMessage: err.message });
  }
}

/**
 * Persists a micro-batch of usage events and updates hourly rollups + Redis counters.
 * @param {Array<object>} rawEvents
 */
async function ingestBatch(rawEvents) {
  if (!Array.isArray(rawEvents) || rawEvents.length === 0) {
    return { ingested: 0, skipped: 0 };
  }

  const validEvents = [];
  let skipped = 0;
  for (const raw of rawEvents) {
    const normalized = normalizeEvent(raw);
    if (normalized) {
      validEvents.push(normalized);
    } else {
      skipped += 1;
    }
  }

  if (validEvents.length === 0) {
    return { ingested: 0, skipped };
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    await UsageEvent.insertBatch(client, validEvents);
    await HourlyMetrics.upsertApiMetricsBatch(client, validEvents);
    await HourlyMetrics.upsertConsumerMetricsBatch(client, validEvents);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  await updateRealtimeCounters(validEvents);

  return { ingested: validEvents.length, skipped };
}

module.exports = {
  normalizeEvent,
  ingestBatch,
};
