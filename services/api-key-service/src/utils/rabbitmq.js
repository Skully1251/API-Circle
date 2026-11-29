'use strict';

const amqp = require('amqplib');
const config = require('../config/env');
const apiKeyService = require('../services/apiKeyService');
const logger = require('./logger');

const VALIDATE_API_KEY_QUEUE = 'api-key.validate';

let connection;
let channel;

async function handleValidationMessage(msg, ch) {
  if (!msg) return;

  const { replyTo, correlationId } = msg.properties || {};

  let payload;
  try {
    payload = JSON.parse(msg.content.toString());
  } catch (err) {
    logger.warn('Received malformed JSON on RabbitMQ RPC queue', { errMessage: err.message });
    if (replyTo) {
      ch.sendToQueue(
        replyTo,
        Buffer.from(JSON.stringify({ valid: false, reason: 'Invalid JSON payload' })),
        { correlationId }
      );
    }
    ch.ack(msg);
    return;
  }

  let result;
  try {
    result = await apiKeyService.validateApiKey(payload?.apiKey, {
      ip: payload?.ip,
      endpoint: payload?.endpoint,
      method: payload?.method,
    });
  } catch (err) {
    logger.error('Error validating API key over RabbitMQ RPC', { errMessage: err.message });
    result = { valid: false, reason: 'Validation error' };
  }

  if (replyTo) {
    ch.sendToQueue(
      replyTo,
      Buffer.from(JSON.stringify(result)),
      { correlationId }
    );
  }
  ch.ack(msg);
}

async function startConsumer() {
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

  await channel.assertQueue(VALIDATE_API_KEY_QUEUE, { durable: true });
  await channel.prefetch(10);
  await channel.consume(VALIDATE_API_KEY_QUEUE, (msg) => handleValidationMessage(msg, channel));

  logger.info(`RabbitMQ RPC consumer listening on queue '${VALIDATE_API_KEY_QUEUE}'`);
  return channel;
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
  VALIDATE_API_KEY_QUEUE,
  startConsumer,
  handleValidationMessage,
  isConnected,
  closeConnection,
};
