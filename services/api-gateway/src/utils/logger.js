'use strict';

const config = require('../config/env');

const LOG_LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const currentLevel =
  config.nodeEnv === 'production' ? LOG_LEVELS.info : LOG_LEVELS.debug;

function format(level, message, meta) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'api-gateway',
    message,
    ...meta,
  };
  return JSON.stringify(entry);
}

const logger = {
  error(msg, meta = {}) {
    if (currentLevel >= LOG_LEVELS.error) console.error(format('error', msg, meta));
  },
  warn(msg, meta = {}) {
    if (currentLevel >= LOG_LEVELS.warn) console.warn(format('warn', msg, meta));
  },
  info(msg, meta = {}) {
    if (currentLevel >= LOG_LEVELS.info) console.log(format('info', msg, meta));
  },
  debug(msg, meta = {}) {
    if (currentLevel >= LOG_LEVELS.debug) console.log(format('debug', msg, meta));
  },
};

module.exports = logger;
