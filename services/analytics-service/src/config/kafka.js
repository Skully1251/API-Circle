'use strict';

const { Kafka, logLevel } = require('kafkajs');
const config = require('./env');
const logger = require('../utils/logger');

const isTest = config.nodeEnv === 'test';

const kafka = new Kafka({
  clientId: config.kafka.clientId,
  brokers: config.kafka.brokers,
  logLevel: isTest ? logLevel.NOTHING : logLevel.WARN,
  retry: {
    initialRetryTime: 300,
    retries: isTest ? 0 : 8,
  },
});

const consumer = kafka.consumer({
  groupId: config.kafka.groupId,
  sessionTimeout: 30000,
  heartbeatInterval: 3000,
});

const state = {
  connected: false,
  running: false,
  lastError: null,
};

let savedOnBatch = null;
let retryTimer = null;
let retryAttempt = 0;
let stopping = false;
let connecting = false;

function scheduleReconnect() {
  if (isTest || stopping || retryTimer || !savedOnBatch) return;

  const delayMs = Math.min(3000 * Math.pow(2, retryAttempt), 30000);
  retryAttempt += 1;

  retryTimer = setTimeout(() => {
    retryTimer = null;
    connectAndRun();
  }, delayMs);
  if (typeof retryTimer.unref === 'function') {
    retryTimer.unref();
  }
}

consumer.on(consumer.events.CONNECT, () => {
  state.connected = true;
  state.lastError = null;
});

consumer.on(consumer.events.DISCONNECT, () => {
  state.connected = false;
  state.running = false;
});

consumer.on(consumer.events.CRASH, ({ payload }) => {
  state.connected = false;
  state.running = false;
  state.lastError = payload?.error?.message || 'Kafka consumer crashed';
  logger.error('Kafka consumer crashed; scheduling reconnect', { errMessage: state.lastError });
  scheduleReconnect();
});

async function ensureTopicExists() {
  const admin = kafka.admin();
  try {
    await admin.connect();
    await admin.createTopics({
      waitForLeaders: true,
      topics: [
        {
          topic: config.kafka.usageTopic,
          numPartitions: 16,
          replicationFactor: 1,
        },
      ],
    });
  } catch (err) {
    logger.warn('Kafka topic ensure skipped', {
      topic: config.kafka.usageTopic,
      errMessage: err.message,
    });
  } finally {
    await admin.disconnect().catch(() => {});
  }
}

async function connectAndRun() {
  if (isTest || stopping || state.running || connecting || !savedOnBatch) return;
  connecting = true;

  try {
    await ensureTopicExists();
    await consumer.connect();
    await consumer.subscribe({
      topic: config.kafka.usageTopic,
      fromBeginning: false,
    });

    state.connected = true;
    state.running = true;
    state.lastError = null;
    retryAttempt = 0;

    await consumer.run({
      eachBatchAutoResolve: false,
      eachBatch: async ({ batch, resolveOffset, heartbeat, isRunning, isStale }) => {
        if (!isRunning() || isStale() || batch.messages.length === 0) {
          return;
        }

        const parsedEvents = [];
        for (const message of batch.messages) {
          if (!message.value) continue;
          try {
            const payload = JSON.parse(message.value.toString('utf8'));
            parsedEvents.push(payload);
          } catch (err) {
            logger.warn('Skipping malformed Kafka usage event', {
              topic: batch.topic,
              partition: batch.partition,
              offset: message.offset,
              errMessage: err.message,
            });
          }
        }

        if (parsedEvents.length > 0) {
          await savedOnBatch(parsedEvents);
        }

        const lastMessage = batch.messages[batch.messages.length - 1];
        if (lastMessage) {
          resolveOffset(lastMessage.offset);
        }
        await heartbeat();
      },
    });

    logger.info('Kafka usage consumer started', {
      topic: config.kafka.usageTopic,
      groupId: config.kafka.groupId,
      brokers: config.kafka.brokers,
    });
  } catch (err) {
    state.connected = false;
    state.running = false;
    state.lastError = err.message;
    logger.warn('Kafka consumer connection failed; retrying in background', {
      errMessage: err.message,
    });
    scheduleReconnect();
  } finally {
    connecting = false;
  }
}

/**
 * Starts the Kafka micro-batch consumer for api.usage.events with automatic retry.
 * @param {(messages: Array<object>) => Promise<void>} onBatch
 */
async function startConsumer(onBatch) {
  if (isTest) return;
  stopping = false;
  savedOnBatch = onBatch;
  await connectAndRun();
}

async function stopConsumer() {
  stopping = true;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (!state.connected && !state.running) return;
  try {
    await consumer.disconnect();
  } catch (err) {
    logger.warn('Error disconnecting Kafka consumer', { errMessage: err.message });
  } finally {
    state.connected = false;
    state.running = false;
  }
}

function getKafkaStatus() {
  return {
    connected: state.connected,
    running: state.running,
    topic: config.kafka.usageTopic,
    lastError: state.lastError,
  };
}

module.exports = {
  kafka,
  consumer,
  startConsumer,
  stopConsumer,
  getKafkaStatus,
};
