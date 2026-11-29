'use strict';

function toHourBucket(date) {
  const d = new Date(date);
  d.setUTCMinutes(0, 0, 0);
  return d.toISOString();
}

/**
 * Upserts pre-aggregated hourly API metrics from a batch of normalized events.
 * @param {import('pg').PoolClient} client
 * @param {Array<object>} events
 */
async function upsertApiMetricsBatch(client, events) {
  if (!events || events.length === 0) return 0;

  const buckets = new Map();
  for (const ev of events) {
    const bucketStart = toHourBucket(ev.occurredAt);
    const key = `${bucketStart}|${ev.apiId || ''}|${ev.apiSlug}|${ev.apiVersion}`;
    let entry = buckets.get(key);
    if (!entry) {
      entry = {
        bucketStart,
        apiId: ev.apiId,
        apiSlug: ev.apiSlug,
        apiVersion: ev.apiVersion,
        totalRequests: 0,
        successRequests: 0,
        clientErrorRequests: 0,
        serverErrorRequests: 0,
        totalDurationMs: 0,
        minDurationMs: ev.durationMs,
        maxDurationMs: ev.durationMs,
      };
      buckets.set(key, entry);
    }

    entry.totalRequests += 1;
    if (ev.statusCode < 400) {
      entry.successRequests += 1;
    } else if (ev.statusCode < 500) {
      entry.clientErrorRequests += 1;
    } else {
      entry.serverErrorRequests += 1;
    }
    entry.totalDurationMs += ev.durationMs;
    if (ev.durationMs < entry.minDurationMs) entry.minDurationMs = ev.durationMs;
    if (ev.durationMs > entry.maxDurationMs) entry.maxDurationMs = ev.durationMs;
  }

  let updated = 0;
  const sql = `
    INSERT INTO analytics.hourly_api_metrics (
      bucket_start, api_id, api_slug, api_version,
      total_requests, success_requests, client_error_requests, server_error_requests,
      total_duration_ms, min_duration_ms, max_duration_ms, updated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
    ON CONFLICT (
      bucket_start,
      COALESCE(api_id, '00000000-0000-0000-0000-000000000000'::uuid),
      api_slug,
      api_version
    )
    DO UPDATE SET
      total_requests = analytics.hourly_api_metrics.total_requests + EXCLUDED.total_requests,
      success_requests = analytics.hourly_api_metrics.success_requests + EXCLUDED.success_requests,
      client_error_requests = analytics.hourly_api_metrics.client_error_requests + EXCLUDED.client_error_requests,
      server_error_requests = analytics.hourly_api_metrics.server_error_requests + EXCLUDED.server_error_requests,
      total_duration_ms = analytics.hourly_api_metrics.total_duration_ms + EXCLUDED.total_duration_ms,
      min_duration_ms = LEAST(analytics.hourly_api_metrics.min_duration_ms, EXCLUDED.min_duration_ms),
      max_duration_ms = GREATEST(analytics.hourly_api_metrics.max_duration_ms, EXCLUDED.max_duration_ms),
      updated_at = NOW()
  `;

  for (const b of buckets.values()) {
    await client.query(sql, [
      b.bucketStart,
      b.apiId,
      b.apiSlug,
      b.apiVersion,
      b.totalRequests,
      b.successRequests,
      b.clientErrorRequests,
      b.serverErrorRequests,
      b.totalDurationMs,
      b.minDurationMs,
      b.maxDurationMs,
    ]);
    updated += 1;
  }
  return updated;
}

/**
 * Upserts pre-aggregated hourly consumer metrics from a batch of normalized events.
 * @param {import('pg').PoolClient} client
 * @param {Array<object>} events
 */
async function upsertConsumerMetricsBatch(client, events) {
  if (!events || events.length === 0) return 0;

  const buckets = new Map();
  for (const ev of events) {
    const bucketStart = toHourBucket(ev.occurredAt);
    const key = `${bucketStart}|${ev.consumerId}|${ev.apiId || ''}|${ev.apiSlug}`;
    let entry = buckets.get(key);
    if (!entry) {
      entry = {
        bucketStart,
        consumerId: ev.consumerId,
        apiId: ev.apiId,
        apiSlug: ev.apiSlug,
        subscriptionId: ev.subscriptionId,
        totalRequests: 0,
        errorRequests: 0,
        totalDurationMs: 0,
      };
      buckets.set(key, entry);
    }

    entry.totalRequests += 1;
    if (ev.isError) entry.errorRequests += 1;
    entry.totalDurationMs += ev.durationMs;
  }

  let updated = 0;
  const sql = `
    INSERT INTO analytics.hourly_consumer_metrics (
      bucket_start, consumer_id, api_id, api_slug, subscription_id,
      total_requests, error_requests, total_duration_ms, updated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
    ON CONFLICT (
      bucket_start,
      consumer_id,
      COALESCE(api_id, '00000000-0000-0000-0000-000000000000'::uuid),
      api_slug
    )
    DO UPDATE SET
      total_requests = analytics.hourly_consumer_metrics.total_requests + EXCLUDED.total_requests,
      error_requests = analytics.hourly_consumer_metrics.error_requests + EXCLUDED.error_requests,
      total_duration_ms = analytics.hourly_consumer_metrics.total_duration_ms + EXCLUDED.total_duration_ms,
      updated_at = NOW()
  `;

  for (const b of buckets.values()) {
    await client.query(sql, [
      b.bucketStart,
      b.consumerId,
      b.apiId,
      b.apiSlug,
      b.subscriptionId,
      b.totalRequests,
      b.errorRequests,
      b.totalDurationMs,
    ]);
    updated += 1;
  }
  return updated;
}

module.exports = {
  toHourBucket,
  upsertApiMetricsBatch,
  upsertConsumerMetricsBatch,
};
