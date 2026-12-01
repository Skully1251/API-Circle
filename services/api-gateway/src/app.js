'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { redis } = require('./config/redis');
const { isConnected: isKafkaConnected } = require('./config/kafka');
const correlationId = require('./middlewares/correlationId');
const controlPlaneRoutes = require('./routes/controlPlaneRoutes');
const dataPlaneRoutes = require('./routes/dataPlaneRoutes');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

// Trust the first proxy (NGINX edge reverse proxy)
app.set('trust proxy', 1);

// Security headers
app.use(helmet());
app.use(cors());

// Step 2: Attach / generate x-correlation-id on every request
app.use(correlationId);

// ─── Health Check ───
app.get('/health', async (_req, res) => {
  const status = { service: 'api-gateway', status: 'ok', checks: {} };

  try {
    await redis.ping();
    status.checks.redis = 'up';
  } catch (_err) {
    status.checks.redis = 'down';
    status.status = 'degraded';
  }

  status.checks.kafka = isKafkaConnected() ? 'up' : 'down';

  const httpStatus = status.status === 'ok' ? 200 : 503;
  return res.status(httpStatus).json(status);
});

// ─── Control Plane (reverse proxy to backend microservices) ───
// Mounted FIRST so specific /api/v1/* prefixes take priority over
// the data-plane catch-all /:slug/:version/*.
// No body parsing — raw request body is piped through to backend services.
app.use(controlPlaneRoutes);

// ─── Data Plane (API proxy with full middleware chain) ───
// Catch-all route: /:slug/:version/* triggers the 13-step pipeline:
//   credential extraction → key validation → rate limiting → quota check → proxy
// No body parsing — raw request body is piped through to upstream providers.
app.use(dataPlaneRoutes);

// ─── 404 Fallback ───
app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found', code: 'NOT_FOUND' });
});

// ─── Centralized Error Handler ───
app.use(errorHandler);

module.exports = app;
