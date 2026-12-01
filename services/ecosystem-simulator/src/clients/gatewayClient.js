'use strict';

const config = require('../config/env');

class GatewayClient {
  constructor(baseUrl = config.gatewayUrl) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async request(path, { method = 'GET', body, token, apiKey, headers = {}, timeoutMs = 10000 } = {}) {
    const reqHeaders = {
      Accept: 'application/json',
      ...headers,
    };

    if (body !== undefined) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    if (token) {
      reqHeaders.Authorization = `Bearer ${token}`;
    }
    if (apiKey) {
      reqHeaders['x-api-circle-key'] = apiKey;
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });

    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }

    return {
      ok: res.ok,
      status: res.status,
      headers: Object.fromEntries(res.headers.entries()),
      data,
    };
  }
}

module.exports = { GatewayClient };
