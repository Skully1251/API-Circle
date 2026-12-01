'use strict';

const config = require('../config/env');
const AppError = require('./AppError');

/**
 * Perform an HTTP JSON request to a downstream microservice.
 * Propagates downstream operational errors (4xx) as AppError.
 */
async function requestService(baseUrl, path, { method = 'GET', headers = {}, body } = {}) {
  const url = `${baseUrl.replace(/\/$/, '')}${path}`;
  let response;

  try {
    response = await fetch(url, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(config.serviceTimeoutMs),
    });
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new AppError(`Upstream service timed out: ${url}`, 504, 'UPSTREAM_TIMEOUT');
    }
    throw new AppError(`Upstream service unavailable: ${err.message}`, 502, 'UPSTREAM_UNAVAILABLE');
  }

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (_err) {
      data = { raw: text };
    }
  }

  if (!response.ok) {
    const message = data?.error || `Upstream request failed with status ${response.status}`;
    const code = data?.code || 'UPSTREAM_ERROR';
    throw new AppError(message, response.status, code);
  }

  return data;
}

module.exports = { requestService };
