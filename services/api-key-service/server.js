'use strict';

const app = require('./src/app');
const config = require('./src/config/env');
const { pool } = require('./src/config/db');
const { redis, authRedis } = require('./src/config/redis');
const rabbitmq = require('./src/utils/rabbitmq');
const logger = require('./src/utils/logger');

let server;

async function start() {
  try {
    await rabbitmq.startConsumer();
  } catch (err) {
    logger.error('Could not connect to RabbitMQ on startup', { errMessage: err.message });
    process.exit(1);
  }

  server = app.listen(config.port, () => {
    logger.info(`API key service listening on port ${config.port}`);
  });
}

async function shutdown(signal) {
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
