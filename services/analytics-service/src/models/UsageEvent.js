'use strict';

const { query } = require('../config/db');

/**
 * Inserts a batch of normalized usage events in a single parameterized query.
 * @param {import('pg').PoolClient} client
 * @param {Array<object>} events
 */
async function insertBatch(client, events) {
  if (!events || events.length === 0) return 0;

  const columnsPerRow = 16;
  const values = [];
  const placeholders = [];

  events.forEach((ev, idx) => {
    const base = idx * columnsPerRow;
    placeholders.push(
      `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11}, $${base + 12}, $${base + 13}, $${base + 14}, $${base + 15}, $${base + 16})`
    );
    values.push(
      ev.correlationId,
      ev.apiId,
      ev.apiSlug,
      ev.apiVersion,
      ev.consumerId,
      ev.subscriptionId,
      ev.apiKeyId,
      ev.endpointPath,
      ev.httpMethod,
      ev.statusCode,
      ev.durationMs,
      ev.requestBytes,
      ev.responseBytes,
      ev.ipAddress,
      ev.userAgent,
      ev.isError
    );
  });

  // Include occurred_at as 17th column so historical/event timestamps are preserved
  const sql = `
    INSERT INTO analytics.usage_events (
      correlation_id, api_id, api_slug, api_version, consumer_id,
      subscription_id, api_key_id, endpoint_path, http_method,
      status_code, duration_ms, request_bytes, response_bytes,
      ip_address, user_agent, is_error, occurred_at
    )
    VALUES ${events
      .map((_, idx) => {
        const b = idx * 17;
        return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10}, $${b + 11}, $${b + 12}, $${b + 13}, $${b + 14}, $${b + 15}, $${b + 16}, $${b + 17})`;
      })
      .join(', ')}
  `;

  const fullValues = [];
  for (const ev of events) {
    fullValues.push(
      ev.correlationId,
      ev.apiId,
      ev.apiSlug,
      ev.apiVersion,
      ev.consumerId,
      ev.subscriptionId,
      ev.apiKeyId,
      ev.endpointPath,
      ev.httpMethod,
      ev.statusCode,
      ev.durationMs,
      ev.requestBytes,
      ev.responseBytes,
      ev.ipAddress,
      ev.userAgent,
      ev.isError,
      ev.occurredAt
    );
  }

  const result = await client.query(sql, fullValues);
  return result.rowCount;
}

async function getApiSummary(apiId, from, to) {
  const sql = `
    SELECT
      COUNT(*)::bigint AS total_requests,
      COUNT(*) FILTER (WHERE status_code < 400)::bigint AS success_requests,
      COUNT(*) FILTER (WHERE status_code >= 400 AND status_code < 500)::bigint AS client_error_requests,
      COUNT(*) FILTER (WHERE status_code >= 500)::bigint AS server_error_requests,
      COALESCE(ROUND(AVG(duration_ms)::numeric, 2), 0) AS avg_latency_ms,
      COALESCE(ROUND(PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2), 0) AS p50_latency_ms,
      COALESCE(ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2), 0) AS p95_latency_ms,
      COALESCE(ROUND(PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2), 0) AS p99_latency_ms,
      COALESCE(MIN(duration_ms), 0)::integer AS min_latency_ms,
      COALESCE(MAX(duration_ms), 0)::integer AS max_latency_ms
    FROM analytics.usage_events
    WHERE api_id = $1
      AND occurred_at >= $2
      AND occurred_at <= $3
  `;
  const { rows } = await query(sql, [apiId, from, to]);
  return rows[0];
}

async function getApiTimeSeries(apiId, from, to, granularity = 'hour') {
  const truncUnit = granularity === 'day' ? 'day' : 'hour';
  const sql = `
    SELECT
      date_trunc('${truncUnit}', occurred_at) AS bucket_start,
      COUNT(*)::bigint AS total_requests,
      COUNT(*) FILTER (WHERE status_code >= 400)::bigint AS error_requests,
      COALESCE(ROUND(AVG(duration_ms)::numeric, 2), 0) AS avg_latency_ms,
      COALESCE(ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2), 0) AS p95_latency_ms
    FROM analytics.usage_events
    WHERE api_id = $1
      AND occurred_at >= $2
      AND occurred_at <= $3
    GROUP BY bucket_start
    ORDER BY bucket_start ASC
  `;
  const { rows } = await query(sql, [apiId, from, to]);
  return rows;
}

async function getApiStatusBreakdown(apiId, from, to) {
  const sql = `
    SELECT
      status_code,
      COUNT(*)::bigint AS count
    FROM analytics.usage_events
    WHERE api_id = $1
      AND occurred_at >= $2
      AND occurred_at <= $3
    GROUP BY status_code
    ORDER BY count DESC, status_code ASC
  `;
  const { rows } = await query(sql, [apiId, from, to]);
  return rows;
}

async function getApiTopEndpoints(apiId, from, to, limit = 20) {
  const sql = `
    SELECT
      endpoint_path,
      http_method,
      COUNT(*)::bigint AS total_requests,
      COUNT(*) FILTER (WHERE status_code >= 400)::bigint AS error_requests,
      COALESCE(ROUND(AVG(duration_ms)::numeric, 2), 0) AS avg_latency_ms,
      COALESCE(ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2), 0) AS p95_latency_ms
    FROM analytics.usage_events
    WHERE api_id = $1
      AND occurred_at >= $2
      AND occurred_at <= $3
    GROUP BY endpoint_path, http_method
    ORDER BY total_requests DESC
    LIMIT $4
  `;
  const { rows } = await query(sql, [apiId, from, to, limit]);
  return rows;
}

async function getApiLogs(apiId, { from, to, statusCode = null, limit = 50, offset = 0 }) {
  const params = [apiId, from, to];
  let statusFilter = '';
  if (statusCode !== null && statusCode !== undefined) {
    params.push(statusCode);
    statusFilter = `AND status_code = $${params.length}`;
  }

  params.push(limit, offset);
  const limitIdx = params.length - 1;
  const offsetIdx = params.length;

  const sql = `
    SELECT
      id,
      correlation_id,
      api_id,
      api_slug,
      api_version,
      consumer_id,
      subscription_id,
      endpoint_path,
      http_method,
      status_code,
      duration_ms,
      is_error,
      occurred_at
    FROM analytics.usage_events
    WHERE api_id = $1
      AND occurred_at >= $2
      AND occurred_at <= $3
      ${statusFilter}
    ORDER BY occurred_at DESC
    LIMIT $${limitIdx} OFFSET $${offsetIdx}
  `;
  const { rows } = await query(sql, params);
  return rows;
}

async function getConsumerSummary(consumerId, from, to) {
  const sql = `
    SELECT
      COUNT(*)::bigint AS total_requests,
      COUNT(*) FILTER (WHERE status_code < 400)::bigint AS success_requests,
      COUNT(*) FILTER (WHERE status_code >= 400)::bigint AS error_requests,
      COALESCE(ROUND(AVG(duration_ms)::numeric, 2), 0) AS avg_latency_ms,
      COALESCE(ROUND(PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2), 0) AS p50_latency_ms,
      COALESCE(ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2), 0) AS p95_latency_ms,
      COALESCE(ROUND(PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2), 0) AS p99_latency_ms
    FROM analytics.usage_events
    WHERE consumer_id = $1
      AND occurred_at >= $2
      AND occurred_at <= $3
  `;
  const { rows } = await query(sql, [consumerId, from, to]);
  return rows[0];
}

async function getConsumerApiBreakdown(consumerId, from, to) {
  const sql = `
    SELECT
      api_id,
      api_slug,
      subscription_id,
      COUNT(*)::bigint AS total_requests,
      COUNT(*) FILTER (WHERE status_code >= 400)::bigint AS error_requests,
      COALESCE(ROUND(AVG(duration_ms)::numeric, 2), 0) AS avg_latency_ms,
      COALESCE(ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2), 0) AS p95_latency_ms
    FROM analytics.usage_events
    WHERE consumer_id = $1
      AND occurred_at >= $2
      AND occurred_at <= $3
    GROUP BY api_id, api_slug, subscription_id
    ORDER BY total_requests DESC
  `;
  const { rows } = await query(sql, [consumerId, from, to]);
  return rows;
}

async function getConsumerTimeSeries(consumerId, from, to, granularity = 'hour') {
  const truncUnit = granularity === 'day' ? 'day' : 'hour';
  const sql = `
    SELECT
      date_trunc('${truncUnit}', occurred_at) AS bucket_start,
      COUNT(*)::bigint AS total_requests,
      COUNT(*) FILTER (WHERE status_code >= 400)::bigint AS error_requests,
      COALESCE(ROUND(AVG(duration_ms)::numeric, 2), 0) AS avg_latency_ms
    FROM analytics.usage_events
    WHERE consumer_id = $1
      AND occurred_at >= $2
      AND occurred_at <= $3
    GROUP BY bucket_start
    ORDER BY bucket_start ASC
  `;
  const { rows } = await query(sql, [consumerId, from, to]);
  return rows;
}

async function getPlatformOverview(from, to, topLimit = 10) {
  const summarySql = `
    SELECT
      COUNT(*)::bigint AS total_requests,
      COUNT(DISTINCT api_id) FILTER (WHERE api_id IS NOT NULL)::bigint AS active_apis,
      COUNT(DISTINCT consumer_id)::bigint AS active_consumers,
      COUNT(*) FILTER (WHERE status_code >= 400)::bigint AS error_requests,
      COALESCE(ROUND(AVG(duration_ms)::numeric, 2), 0) AS avg_latency_ms,
      COALESCE(ROUND(PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2), 0) AS p50_latency_ms,
      COALESCE(ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2), 0) AS p95_latency_ms,
      COALESCE(ROUND(PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2), 0) AS p99_latency_ms
    FROM analytics.usage_events
    WHERE occurred_at >= $1
      AND occurred_at <= $2
  `;
  const topApisSql = `
    SELECT
      api_id,
      api_slug,
      COUNT(*)::bigint AS total_requests,
      COUNT(*) FILTER (WHERE status_code >= 400)::bigint AS error_requests,
      COALESCE(ROUND(AVG(duration_ms)::numeric, 2), 0) AS avg_latency_ms
    FROM analytics.usage_events
    WHERE occurred_at >= $1
      AND occurred_at <= $2
    GROUP BY api_id, api_slug
    ORDER BY total_requests DESC
    LIMIT $3
  `;

  const [summaryRes, topApisRes] = await Promise.all([
    query(summarySql, [from, to]),
    query(topApisSql, [from, to, topLimit]),
  ]);

  return {
    summary: summaryRes.rows[0],
    topApis: topApisRes.rows,
  };
}

module.exports = {
  insertBatch,
  getApiSummary,
  getApiTimeSeries,
  getApiStatusBreakdown,
  getApiTopEndpoints,
  getApiLogs,
  getConsumerSummary,
  getConsumerApiBreakdown,
  getConsumerTimeSeries,
  getPlatformOverview,
};
