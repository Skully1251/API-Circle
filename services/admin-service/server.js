'use strict';

const app = require('./src/app');
const config = require('./src/config/env');
const { pool } = require('./src/config/db');
const { redis, authRedis } = require('./src/config/redis');
const rabbitmq = require('./src/utils/rabbitmq');
const logger = require('./src/utils/logger');

const server = app.listen(config.port, async () => {
  logger.info(`Admin service listening on port ${config.port}`, { env: config.nodeEnv });
  try {
    await rabbitmq.getChannel();
    logger.info('Connected to RabbitMQ');
  } catch (err) {
    logger.warn('Initial RabbitMQ connection failed (will retry on publish)', {
      errMessage: err.message,
    });
  }
});

async function shutdown(signal) {
  logger.info(`Received ${signal}, shutting down admin-service gracefully`);
  server.close(async () => {
    try {
      await pool.end();
      await redis.quit();
      await authRedis.quit();
      await rabbitmq.closeConnection();
    } catch (err) {
      logger.error('Error during graceful shutdown', { errMessage: err.message });
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
