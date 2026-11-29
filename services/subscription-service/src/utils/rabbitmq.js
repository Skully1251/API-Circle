'use strict';

const amqp = require('amqplib');
const config = require('../config/env');
const logger = require('./logger');

const NOTIFICATION_DISPATCH_QUEUE = 'notification.dispatch';

let connection;
let channel;

async function ensureChannel() {
  if (channel) return channel;
  if (!config.rabbitmqUrl) return null;

  connection = await amqp.connect(config.rabbitmqUrl);
  connection.on('error', (error) => {
    logger.error('RabbitMQ connection error', { errMessage: error.message });
  });
  connection.on('close', () => {
    connection = undefined;
    channel = undefined;
  });

  channel = await connection.createChannel();
  channel.on('close', () => {
    channel = undefined;
  });

  await channel.assertQueue(NOTIFICATION_DISPATCH_QUEUE, { durable: true });
  return channel;
}

/**
 * Publishes an async notification task (e.g., quota 80%/100% alert or subscription event)
 * to RabbitMQ's `notification.dispatch` queue. Fails non-fatally if RabbitMQ is unavailable.
 */
async function publishNotification(payload) {
  if (!config.rabbitmqUrl) return false;
  try {
    const ch = await ensureChannel();
    if (!ch) return false;
    return ch.sendToQueue(
      NOTIFICATION_DISPATCH_QUEUE,
      Buffer.from(JSON.stringify(payload)),
      { persistent: true, contentType: 'application/json' }
    );
  } catch (err) {
    logger.warn('Failed to publish notification event to RabbitMQ', {
      errMessage: err.message,
      eventType: payload?.type,
    });
    return false;
  }
}

function isConnected() {
  return Boolean(connection && channel);
}

async function closeConnection() {
  try {
    if (channel) await channel.close();
    if (connection) await connection.close();
  } finally {
    channel = undefined;
    connection = undefined;
  }
}

module.exports = {
  NOTIFICATION_DISPATCH_QUEUE,
  publishNotification,
  isConnected,
  closeConnection,
};
