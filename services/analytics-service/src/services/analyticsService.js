'use strict';

const { redis, KEYS } = require('../config/redis');
const UsageEvent = require('../models/UsageEvent');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

const WINDOW_MS = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

function resolveTimeRange({ window = '24h', from, to, granularity } = {}) {
  let toDate = to ? new Date(to) : new Date();
  if (Number.isNaN(toDate.getTime())) {
    throw new AppError('Invalid "to" timestamp', 400, 'VALIDATION_ERROR');
  }

  let fromDate;
  let windowKey;
  if (from) {
    fromDate = new Date(from);
    if (Number.isNaN(fromDate.getTime())) {
      throw new AppError('Invalid "from" timestamp', 400, 'VALIDATION_ERROR');
    }
    windowKey = `${fromDate.toISOString()}_${toDate.toISOString()}`;
  } else {
    const duration = WINDOW_MS[window];
    if (!duration) {
      throw new AppError('window must be one of 1h, 24h, 7d, 30d', 400, 'VALIDATION_ERROR');
    }
    fromDate = new Date(toDate.getTime() - duration);
    windowKey = window;
  }

  if (fromDate > toDate) {
    throw new AppError('"from" must be earlier than or equal to "to"', 400, 'VALIDATION_ERROR');
  }

  const resolvedGranularity = granularity || (window === '7d' || window === '30d' ? 'day' : 'hour');
  if (resolvedGranularity !== 'hour' && resolvedGranularity !== 'day') {
    throw new AppError('granularity must be "hour" or "day"', 400, 'VALIDATION_ERROR');
  }

  return {
    from: fromDate.toISOString(),
    to: toDate.toISOString(),
    windowKey,
    granularity: resolvedGranularity,
  };
}

function toNumber(val) {
  const n = Number(val || 0);
  return Number.isFinite(n) ? n : 0;
}

function computeErrorRate(errorCount, totalCount) {
  if (!totalCount) return 0;
  return Number(((errorCount / totalCount) * 100).toFixed(2));
}

async function readCache(key) {
  try {
    const cached = await redis.get(key);
    return cached ? JSON.parse(cached) : null;
  } catch (err) {
    logger.warn('Redis cache read failed', { key, errMessage: err.message });
    return null;
  }
}

async function writeCache(key, value, ttlSeconds = KEYS.USAGE_CACHE_TTL) {
  try {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch (err) {
    logger.warn('Redis cache write failed', { key, errMessage: err.message });
  }
}

async function getApiUsage(apiId, queryParams = {}) {
  const range = resolveTimeRange(queryParams);
  const cacheKey = KEYS.apiUsage(apiId, range.windowKey, range.granularity);

  if (!queryParams.from && !queryParams.to) {
    const cached = await readCache(cacheKey);
    if (cached) return cached;
  }

  const [summaryRow, timeSeriesRows, statusRows] = await Promise.all([
    UsageEvent.getApiSummary(apiId, range.from, range.to),
    UsageEvent.getApiTimeSeries(apiId, range.from, range.to, range.granularity),
    UsageEvent.getApiStatusBreakdown(apiId, range.from, range.to),
  ]);

  const totalRequests = toNumber(summaryRow?.total_requests);
  const clientErrors = toNumber(summaryRow?.client_error_requests);
  const serverErrors = toNumber(summaryRow?.server_error_requests);
  const totalErrors = clientErrors + serverErrors;

  const payload = {
    apiId,
    range: {
      from: range.from,
      to: range.to,
      granularity: range.granularity,
    },
    summary: {
      totalRequests,
      successRequests: toNumber(summaryRow?.success_requests),
      errorRequests: totalErrors,
      clientErrorRequests: clientErrors,
      serverErrorRequests: serverErrors,
      errorRate: computeErrorRate(totalErrors, totalRequests),
      avgLatencyMs: toNumber(summaryRow?.avg_latency_ms),
      p50LatencyMs: toNumber(summaryRow?.p50_latency_ms),
      p95LatencyMs: toNumber(summaryRow?.p95_latency_ms),
      p99LatencyMs: toNumber(summaryRow?.p99_latency_ms),
      minLatencyMs: toNumber(summaryRow?.min_latency_ms),
      maxLatencyMs: toNumber(summaryRow?.max_latency_ms),
    },
    statusBreakdown: statusRows.map((row) => ({
      statusCode: Number(row.status_code),
      count: toNumber(row.count),
    })),
    timeSeries: timeSeriesRows.map((row) => ({
      bucketStart: row.bucket_start,
      totalRequests: toNumber(row.total_requests),
      errorRequests: toNumber(row.error_requests),
      avgLatencyMs: toNumber(row.avg_latency_ms),
      p95LatencyMs: toNumber(row.p95_latency_ms),
    })),
  };

  if (!queryParams.from && !queryParams.to) {
    await writeCache(cacheKey, payload);
  }

  return payload;
}

async function getApiEndpoints(apiId, queryParams = {}) {
  const range = resolveTimeRange(queryParams);
  const limit = Math.min(Math.max(Number(queryParams.limit || 20), 1), 100);
  const cacheKey = KEYS.apiEndpoints(apiId, `${range.windowKey}:${limit}`);

  if (!queryParams.from && !queryParams.to) {
    const cached = await readCache(cacheKey);
    if (cached) return cached;
  }

  const rows = await UsageEvent.getApiTopEndpoints(apiId, range.from, range.to, limit);
  const payload = {
    apiId,
    range: { from: range.from, to: range.to },
    endpoints: rows.map((row) => {
      const total = toNumber(row.total_requests);
      const errors = toNumber(row.error_requests);
      return {
        endpointPath: row.endpoint_path,
        httpMethod: row.http_method,
        totalRequests: total,
        errorRequests: errors,
        errorRate: computeErrorRate(errors, total),
        avgLatencyMs: toNumber(row.avg_latency_ms),
        p95LatencyMs: toNumber(row.p95_latency_ms),
      };
    }),
  };

  if (!queryParams.from && !queryParams.to) {
    await writeCache(cacheKey, payload);
  }

  return payload;
}

async function getApiLogs(apiId, queryParams = {}) {
  const range = resolveTimeRange(queryParams);
  const limit = Math.min(Math.max(Number(queryParams.limit || 50), 1), 200);
  const offset = Math.max(Number(queryParams.offset || 0), 0);

  let statusCode = null;
  if (queryParams.statusCode !== undefined && queryParams.statusCode !== '') {
    statusCode = Number(queryParams.statusCode);
    if (!Number.isInteger(statusCode) || statusCode < 100 || statusCode > 599) {
      throw new AppError('statusCode must be a valid HTTP status (100-599)', 400, 'VALIDATION_ERROR');
    }
  }

  const rows = await UsageEvent.getApiLogs(apiId, {
    from: range.from,
    to: range.to,
    statusCode,
    limit,
    offset,
  });

  return {
    apiId,
    range: { from: range.from, to: range.to },
    pagination: { limit, offset, count: rows.length },
    logs: rows.map((r) => ({
      id: r.id,
      correlationId: r.correlation_id,
      apiSlug: r.api_slug,
      apiVersion: r.api_version,
      consumerId: r.consumer_id,
      subscriptionId: r.subscription_id,
      endpointPath: r.endpoint_path,
      httpMethod: r.http_method,
      statusCode: Number(r.status_code),
      durationMs: Number(r.duration_ms),
      isError: Boolean(r.is_error),
      occurredAt: r.occurred_at,
    })),
  };
}

async function getConsumerUsage(consumerId, queryParams = {}) {
  const range = resolveTimeRange(queryParams);
  const cacheKey = KEYS.consumerUsage(consumerId, range.windowKey, range.granularity);

  if (!queryParams.from && !queryParams.to) {
    const cached = await readCache(cacheKey);
    if (cached) return cached;
  }

  const [summaryRow, apiRows, timeSeriesRows] = await Promise.all([
    UsageEvent.getConsumerSummary(consumerId, range.from, range.to),
    UsageEvent.getConsumerApiBreakdown(consumerId, range.from, range.to),
    UsageEvent.getConsumerTimeSeries(consumerId, range.from, range.to, range.granularity),
  ]);

  const totalRequests = toNumber(summaryRow?.total_requests);
  const errorRequests = toNumber(summaryRow?.error_requests);

  const payload = {
    consumerId,
    range: {
      from: range.from,
      to: range.to,
      granularity: range.granularity,
    },
    summary: {
      totalRequests,
      successRequests: toNumber(summaryRow?.success_requests),
      errorRequests,
      errorRate: computeErrorRate(errorRequests, totalRequests),
      avgLatencyMs: toNumber(summaryRow?.avg_latency_ms),
      p50LatencyMs: toNumber(summaryRow?.p50_latency_ms),
      p95LatencyMs: toNumber(summaryRow?.p95_latency_ms),
      p99LatencyMs: toNumber(summaryRow?.p99_latency_ms),
    },
    apis: apiRows.map((row) => {
      const apiTotal = toNumber(row.total_requests);
      const apiErrors = toNumber(row.error_requests);
      return {
        apiId: row.api_id,
        apiSlug: row.api_slug,
        subscriptionId: row.subscription_id,
        totalRequests: apiTotal,
        errorRequests: apiErrors,
        errorRate: computeErrorRate(apiErrors, apiTotal),
        avgLatencyMs: toNumber(row.avg_latency_ms),
        p95LatencyMs: toNumber(row.p95_latency_ms),
      };
    }),
    timeSeries: timeSeriesRows.map((row) => ({
      bucketStart: row.bucket_start,
      totalRequests: toNumber(row.total_requests),
      errorRequests: toNumber(row.error_requests),
      avgLatencyMs: toNumber(row.avg_latency_ms),
    })),
  };

  if (!queryParams.from && !queryParams.to) {
    await writeCache(cacheKey, payload);
  }

  return payload;
}

async function getPlatformOverview(queryParams = {}) {
  const range = resolveTimeRange(queryParams);
  const limit = Math.min(Math.max(Number(queryParams.limit || 10), 1), 50);
  const cacheKey = KEYS.overview(`${range.windowKey}:${limit}`);

  if (!queryParams.from && !queryParams.to) {
    const cached = await readCache(cacheKey);
    if (cached) return cached;
  }

  const { summary, topApis } = await UsageEvent.getPlatformOverview(range.from, range.to, limit);
  const totalRequests = toNumber(summary?.total_requests);
  const errorRequests = toNumber(summary?.error_requests);

  const payload = {
    range: { from: range.from, to: range.to },
    summary: {
      totalRequests,
      activeApis: toNumber(summary?.active_apis),
      activeConsumers: toNumber(summary?.active_consumers),
      errorRequests,
      errorRate: computeErrorRate(errorRequests, totalRequests),
      avgLatencyMs: toNumber(summary?.avg_latency_ms),
      p50LatencyMs: toNumber(summary?.p50_latency_ms),
      p95LatencyMs: toNumber(summary?.p95_latency_ms),
      p99LatencyMs: toNumber(summary?.p99_latency_ms),
    },
    topApis: topApis.map((row) => {
      const apiTotal = toNumber(row.total_requests);
      const apiErrors = toNumber(row.error_requests);
      return {
        apiId: row.api_id,
        apiSlug: row.api_slug,
        totalRequests: apiTotal,
        errorRequests: apiErrors,
        errorRate: computeErrorRate(apiErrors, apiTotal),
        avgLatencyMs: toNumber(row.avg_latency_ms),
      };
    }),
  };

  if (!queryParams.from && !queryParams.to) {
    await writeCache(cacheKey, payload);
  }

  return payload;
}

module.exports = {
  resolveTimeRange,
  getApiUsage,
  getApiEndpoints,
  getApiLogs,
  getConsumerUsage,
  getPlatformOverview,
};
