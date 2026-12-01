'use strict';

const amqp = require('amqplib');
const config = require('../config/env');
const logger = require('./logger');

const NOTIFICATION_DISPATCH_QUEUE = 'notification.dispatch';
const ADMIN_AUDIT_QUEUE = 'admin.audit';

let connection;
let channel;

async function getChannel() {
  if (channel) {
    return channel;
  }

  connection = await amqp.connect(config.rabbitmqUrl);
  connection.on('close', () => {
    connection = undefined;
    channel = undefined;
  });
  connection.on('error', (err) => {
    logger.error('RabbitMQ connection error', { errMessage: err.message });
  });

  channel = await connection.createChannel();
  channel.on('close', () => {
    channel = undefined;
  });

  await channel.assertQueue(NOTIFICATION_DISPATCH_QUEUE, { durable: true });
  await channel.assertQueue(ADMIN_AUDIT_QUEUE, { durable: true });

  return channel;
}

/**
 * Publish a notification task to RabbitMQ (`notification.dispatch`).
 * Best-effort: logs a warning instead of failing the admin request if RabbitMQ is unavailable.
 */
async function publishNotification(payload) {
  try {
    const ch = await getChannel();
    ch.sendToQueue(
      NOTIFICATION_DISPATCH_QUEUE,
      Buffer.from(JSON.stringify({ ...payload, emittedAt: new Date().toISOString() })),
      { persistent: true, contentType: 'application/json' }
    );
    return true;
  } catch (err) {
    logger.warn('Failed to publish notification to RabbitMQ', { errMessage: err.message });
    return false;
  }
}

/**
 * Publish an administrative audit event to RabbitMQ (`admin.audit`).
 */
async function publishAuditEvent(event) {
  try {
    const ch = await getChannel();
    ch.sendToQueue(
      ADMIN_AUDIT_QUEUE,
      Buffer.from(JSON.stringify({ ...event, emittedAt: new Date().toISOString() })),
      { persistent: true, contentType: 'application/json' }
    );
    return true;
  } catch (err) {
    logger.warn('Failed to publish audit event to RabbitMQ', { errMessage: err.message });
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
  ADMIN_AUDIT_QUEUE,
  getChannel,
  publishNotification,
  publishAuditEvent,
  isConnected,
  closeConnection,
};
