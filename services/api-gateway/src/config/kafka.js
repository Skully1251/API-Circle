'use strict';

const { Kafka, logLevel } = require('kafkajs');
const config = require('./env');
const logger = require('../utils/logger');

const kafka = new Kafka({
  clientId: config.kafka.clientId,
  brokers: config.kafka.brokers,
  logLevel: config.nodeEnv === 'production' ? logLevel.WARN : logLevel.ERROR,
  retry: { retries: 3, initialRetryTime: 100 },
});

let producer = null;
let connected = false;

/**
 * Connects the Kafka producer. Called once at server startup.
 */
async function connectProducer() {
  if (connected) return;
  try {
    producer = kafka.producer({
      allowAutoTopicCreation: true,
      transactionTimeout: 30000,
    });
    await producer.connect();
    connected = true;
    logger.info('Kafka producer connected');
  } catch (err) {
    logger.error('Failed to connect Kafka producer', { errMessage: err.message });
  }
}

/**
 * Fire-and-forget event send. Non-blocking, failures are only logged.
 * @param {string} topic  Kafka topic (default: api.usage.events)
 * @param {string} key    Partition key (consumerId for affinity)
 * @param {object} payload Event payload
 */
async function sendEvent(topic, key, payload) {
  if (!connected || !producer) return;
  try {
    await producer.send({
      topic,
      messages: [{ key, value: JSON.stringify(payload) }],
    });
  } catch (err) {
    logger.warn('Failed to send Kafka event', { topic, errMessage: err.message });
  }
}

async function disconnectProducer() {
  if (producer) {
    try {
      await producer.disconnect();
    } catch (_) { /* swallow */ }
    connected = false;
  }
}

function isConnected() {
  return connected;
}

module.exports = { connectProducer, sendEvent, disconnectProducer, isConnected };
