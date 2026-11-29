'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { pool } = require('./config/db');
const { redis } = require('./config/redis');
const rabbitmq = require('./utils/rabbitmq');
const apiKeyRoutes = require('./routes/apiKeyRoutes');
const internalRoutes = require('./routes/internalRoutes');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '64kb' }));

// Health check endpoint
app.get('/health', async (_req, res) => {
  const status = { service: 'api-key-service', status: 'ok', checks: {} };

  try {
    await pool.query('SELECT 1');
    status.checks.postgres = 'up';
  } catch (_err) {
    status.checks.postgres = 'down';
    status.status = 'degraded';
  }

  try {
    await redis.ping();
    status.checks.redis = 'up';
  } catch (_err) {
    status.checks.redis = 'down';
    status.status = 'degraded';
  }

  status.checks.rabbitmq = rabbitmq.isConnected() ? 'up' : 'down';
  if (status.checks.rabbitmq === 'down') {
    status.status = 'degraded';
  }

  const httpStatus = status.status === 'ok' ? 200 : 503;
  return res.status(httpStatus).json(status);
});

// REST routes (mount both /api-keys per AGENT.md and /api/v1/api-keys for gateway consistency)
app.use('/api-keys', apiKeyRoutes);
app.use('/api/v1/api-keys', apiKeyRoutes);
app.use('/api/v1/internal', internalRoutes);

// 404 fallback
app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found', code: 'NOT_FOUND' });
});

// Centralized error handler
app.use(errorHandler);

module.exports = app;
