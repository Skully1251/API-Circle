'use strict';

const { randomUUID } = require('node:crypto');

/**
 * Step 2: Attaches or generates an x-correlation-id UUIDv4.
 * Preserves an incoming correlation ID from the client or NGINX,
 * otherwise generates a new one.
 */
function correlationId(req, res, next) {
  const id = req.headers['x-correlation-id'] || randomUUID();
  req.correlationId = id;
  res.setHeader('x-correlation-id', id);
  next();
}

module.exports = correlationId;
