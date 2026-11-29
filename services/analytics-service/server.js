'use strict';

const app = require('./src/app');
const config = require('./src/config/env');
const { pool } = require('./src/config/db');
const { redis, authRedis } = require('./src/config/redis');
const { startConsumer, stopConsumer } = require('./src/config/kafka');
const ingestionService = require('./src/services/ingestionService');
const logger = require('./src/utils/logger');

const server = app.listen(config.port, () => {
  logger.info(`Analytics service listening on port ${config.port}`);
  startConsumer((events) => ingestionService.ingestBatch(events));
});

async function shutdown(signal) {
  logger.info(`Received ${signal}, shutting down gracefully`);
  server.close(async () => {
    try {
      await Promise.allSettled([
        stopConsumer(),
        pool.end(),
        redis.quit(),
        authRedis.quit(),
      ]);
    } finally {
      process.exit(0);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
