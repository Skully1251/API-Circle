'use strict';

const app = require('./src/app');
const config = require('./src/config/env');
const { redis } = require('./src/config/redis');
const { connectProducer, disconnectProducer } = require('./src/config/kafka');
const logger = require('./src/utils/logger');

const server = app.listen(config.port, () => {
  logger.info(`API Gateway listening on port ${config.port}`);
  connectProducer();
});

// ─── Graceful Shutdown ───
async function shutdown(signal) {
  logger.info(`Received ${signal}, shutting down gracefully`);
  server.close(async () => {
    try {
      await Promise.allSettled([disconnectProducer(), redis.quit()]);
    } finally {
      process.exit(0);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
