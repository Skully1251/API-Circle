'use strict';

const app = require('./src/app');
const config = require('./src/config/env');
const { pool } = require('./src/config/db');
const { redis, authRedis } = require('./src/config/redis');
const rabbitmq = require('./src/utils/rabbitmq');
const logger = require('./src/utils/logger');

let server;
let isShuttingDown = false;

const MAX_RABBITMQ_RETRIES = 10;
const INITIAL_RETRY_DELAY_MS = 1000;
const MAX_RETRY_DELAY_MS = 5000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function connectRabbitMQWithRetry() {
  for (let attempt = 1; attempt <= MAX_RABBITMQ_RETRIES; attempt += 1) {
    if (isShuttingDown) return false;
    try {
      await rabbitmq.startConsumer();
      return true;
    } catch (err) {
      if (attempt === MAX_RABBITMQ_RETRIES) {
        logger.error('Could not connect to RabbitMQ after retries', {
          attempt,
          errMessage: err.message,
        });
        throw err;
      }
      const delayMs = Math.min(INITIAL_RETRY_DELAY_MS * attempt, MAX_RETRY_DELAY_MS);
      logger.warn('RabbitMQ not ready yet, retrying connection', {
        attempt,
        maxRetries: MAX_RABBITMQ_RETRIES,
        delayMs,
        errMessage: err.message,
      });
      await sleep(delayMs);
    }
  }
  return false;
}

async function start() {
  try {
    const connected = await connectRabbitMQWithRetry();
    if (!connected || isShuttingDown) return;
  } catch (_err) {
    process.exit(1);
  }

  server = app.listen(config.port, () => {
    logger.info(`API key service listening on port ${config.port}`);
  });
}

async function shutdown(signal) {
  isShuttingDown = true;
  logger.info(`Received ${signal}, shutting down gracefully`);
  const closeServer = server
    ? new Promise((resolve) => server.close(resolve))
    : Promise.resolve();

  await closeServer;
  try {
    await Promise.allSettled([
      pool.end(),
      redis.quit(),
      authRedis.quit(),
      rabbitmq.closeConnection(),
    ]);
  } finally {
    process.exit(0);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
