'use strict';

const app = require('./src/app');
const config = require('./src/config/env');

const server = app.listen(config.port, () => {
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      service: 'mock-provider-service',
      level: 'info',
      message: `Mock provider service listening on port ${config.port}`,
    })
  );
});

function shutdown(signal) {
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      service: 'mock-provider-service',
      level: 'info',
      message: `Received ${signal}, shutting down mock-provider-service`,
    })
  );
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
