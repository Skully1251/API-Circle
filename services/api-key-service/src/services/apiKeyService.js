'use strict';

const ApiKey = require('../models/ApiKey');
const KeyUsageLog = require('../models/KeyUsageLog');
const db = require('../config/db');
const { redis, KEYS } = require('../config/redis');
const { generateApiKey, hashApiKey } = require('../utils/crypto');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

function buildCachedMetadata(record, plan) {
  return {
    id: record.id,
    consumerId: record.consumer_id,
    subscriptionId: record.subscription_id,
    apiId: record.api_id,
    plan: plan || record.plan || null,
    name: record.name || null,
    status: record.status,
    expiresAt: record.expires_at ? new Date(record.expires_at).toISOString() : null,
  };
}

function isExpired(expiresAt) {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() <= Date.now();
}

async function cacheKeyMetadata(keyHash, metadata) {
  try {
    await redis.set(KEYS.hash(keyHash), JSON.stringify(metadata), 'EX', KEYS.HASH_TTL);
    await redis.set(KEYS.status(metadata.id), metadata.status, 'EX', KEYS.STATUS_TTL);
  } catch (err) {
    logger.warn('Failed to cache API key metadata in Redis', { errMessage: err.message });
  }
}

async function evictKeyCaches({ keyHash, id, consumerId, keyPrefix }) {
  const keysToDelete = [];
  if (keyHash) keysToDelete.push(KEYS.hash(keyHash));
  if (id) keysToDelete.push(KEYS.status(id));
  if (consumerId) keysToDelete.push(KEYS.consumer(consumerId));
  if (keyPrefix) keysToDelete.push(KEYS.exists(keyPrefix));
  if (keysToDelete.length === 0) return;

  try {
    await redis.del(...keysToDelete);
  } catch (err) {
    logger.warn('Failed to evict API key caches in Redis', { errMessage: err.message });
  }
}

async function invalidateConsumerCache(consumerId) {
  if (!consumerId) return;
  try {
    await redis.del(KEYS.consumer(consumerId));
  } catch (err) {
    logger.warn('Failed to invalidate consumer key cache', { errMessage: err.message });
  }
}

const apiKeyService = {
  /**
   * Issues a new dual-token API key.
   * Plaintext key is returned ONCE in the response and never persisted.
   */
  async issueKey({ consumerId, subscriptionId, apiId, name, expiresAt, plan }) {
    if (expiresAt && isExpired(expiresAt)) {
      throw new AppError('expiresAt must be a future timestamp', 400, 'VALIDATION_ERROR');
    }

    const { plaintextKey, keyPrefix, keyHash } = generateApiKey();

    const created = await ApiKey.create({
      consumerId,
      subscriptionId,
      apiId,
      keyPrefix,
      keyHash,
      name: name ? String(name).trim() : null,
      expiresAt: expiresAt || null,
    });

    const metadata = buildCachedMetadata(created, plan);
    await cacheKeyMetadata(keyHash, metadata);
    await invalidateConsumerCache(consumerId);

    return {
      apiKey: plaintextKey,
      keyPrefix: created.key_prefix,
      id: created.id,
      consumerId: created.consumer_id,
      subscriptionId: created.subscription_id,
      apiId: created.api_id,
      name: created.name,
      status: created.status,
      expiresAt: created.expires_at,
      createdAt: created.created_at,
    };
  },

  /**
   * Lists all non-deleted API keys for a consumer (without key_hash or plaintext).
   */
  async listConsumerKeys(consumerId) {
    const cacheKey = KEYS.consumer(consumerId);
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (err) {
      logger.warn('Redis read failed for consumer keys', { errMessage: err.message });
    }

    const keys = await ApiKey.findByConsumer(consumerId);
    try {
      await redis.set(cacheKey, JSON.stringify(keys), 'EX', KEYS.CONSUMER_TTL);
    } catch (err) {
      logger.warn('Redis write failed for consumer keys', { errMessage: err.message });
    }

    return keys;
  },

  /**
   * Fetches a single API key by ID (without key_hash or plaintext).
   */
  async getKeyById(id) {
    const key = await ApiKey.findById(id);
    if (!key) {
      throw new AppError('API key not found', 404, 'KEY_NOT_FOUND');
    }
    return key;
  },

  /**
   * Rotates an active API key: revokes the old key and issues a replacement
   * inside a PostgreSQL transaction, evicting the old key from Redis immediately.
   */
  async rotateKey(id, { actorId, isAdmin = false, expiresAt, plan } = {}) {
    const existing = await ApiKey.findById(id);
    if (!existing) {
      throw new AppError('API key not found', 404, 'KEY_NOT_FOUND');
    }
    if (!isAdmin && actorId && existing.consumer_id !== actorId) {
      throw new AppError('You do not have permission to rotate this API key', 403, 'FORBIDDEN');
    }
    if (existing.status !== 'active') {
      throw new AppError(`Cannot rotate a key with status '${existing.status}'`, 409, 'KEY_NOT_ACTIVE');
    }
    if (expiresAt && isExpired(expiresAt)) {
      throw new AppError('expiresAt must be a future timestamp', 400, 'VALIDATION_ERROR');
    }

    const { plaintextKey, keyPrefix, keyHash } = generateApiKey();
    const effectiveExpiry = expiresAt !== undefined ? expiresAt : existing.expires_at;

    const client = await db.getClient();
    let revokedOld;
    let createdNew;
    try {
      await client.query('BEGIN');

      const revokeRes = await client.query(
        `UPDATE api_keys.api_keys
         SET status = 'revoked', revoked_at = NOW(), revoked_reason = 'rotated', updated_at = NOW()
         WHERE id = $1 AND status = 'active' AND deleted_at IS NULL
         RETURNING id, consumer_id, key_prefix, key_hash`,
        [id]
      );

      if (revokeRes.rowCount === 0) {
        throw new AppError('API key is no longer active', 409, 'KEY_NOT_ACTIVE');
      }
      revokedOld = revokeRes.rows[0];

      const insertRes = await client.query(
        `INSERT INTO api_keys.api_keys
           (consumer_id, subscription_id, api_id, key_prefix, key_hash, name, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, consumer_id, subscription_id, api_id, key_prefix, name, status, expires_at, created_at`,
        [
          existing.consumer_id,
          existing.subscription_id,
          existing.api_id,
          keyPrefix,
          keyHash,
          existing.name,
          effectiveExpiry || null,
        ]
      );
      createdNew = insertRes.rows[0];

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await evictKeyCaches({
      keyHash: revokedOld.key_hash,
      id: revokedOld.id,
      consumerId: revokedOld.consumer_id,
      keyPrefix: revokedOld.key_prefix,
    });
    await cacheKeyMetadata(keyHash, buildCachedMetadata(createdNew, plan));

    return {
      apiKey: plaintextKey,
      keyPrefix: createdNew.key_prefix,
      id: createdNew.id,
      consumerId: createdNew.consumer_id,
      subscriptionId: createdNew.subscription_id,
      apiId: createdNew.api_id,
      name: createdNew.name,
      status: createdNew.status,
      expiresAt: createdNew.expires_at,
      createdAt: createdNew.created_at,
      rotatedFromId: revokedOld.id,
    };
  },

  /**
   * Revokes an API key in PostgreSQL and immediately evicts its Redis caches.
   */
  async revokeKey(id, { reason, actorId, isAdmin = false } = {}) {
    const existing = await ApiKey.findById(id);
    if (!existing) {
      throw new AppError('API key not found', 404, 'KEY_NOT_FOUND');
    }
    if (!isAdmin && actorId && existing.consumer_id !== actorId) {
      throw new AppError('You do not have permission to revoke this API key', 403, 'FORBIDDEN');
    }

    const revoked = await ApiKey.revoke(id, reason || 'revoked_by_user');
    if (!revoked) {
      throw new AppError('API key not found', 404, 'KEY_NOT_FOUND');
    }

    await evictKeyCaches({
      keyHash: revoked.key_hash,
      id: revoked.id,
      consumerId: revoked.consumer_id,
      keyPrefix: revoked.key_prefix,
    });

    return {
      id: revoked.id,
      consumerId: revoked.consumer_id,
      keyPrefix: revoked.key_prefix,
      status: revoked.status,
      revokedAt: revoked.revoked_at,
      revokedReason: revoked.revoked_reason,
    };
  },

  /**
   * Revokes all active API keys associated with a subscription (e.g., on cancellation)
   * and evicts every revoked key from Redis.
   */
  async revokeSubscriptionKeys(subscriptionId, reason = 'subscription_cancelled') {
    const revokedRows = await ApiKey.revokeBySubscriptionReturning(subscriptionId, reason);
    await Promise.all(
      revokedRows.map((row) =>
        evictKeyCaches({
          keyHash: row.key_hash,
          id: row.id,
          consumerId: row.consumer_id,
          keyPrefix: row.key_prefix,
        })
      )
    );
    return {
      subscriptionId,
      revokedCount: revokedRows.length,
    };
  },

  /**
   * Validates a plaintext API key (used by RabbitMQ RPC `api-key.validate` and internal REST).
   * Checks Redis first (`apikey:hash:{sha256}`), falls back to PostgreSQL on cache miss,
   * enforces status & expiry, and returns `{ valid, key, user }` (compatible with user-service).
   */
  async validateApiKey(plaintextKey, { ip, endpoint, method } = {}) {
    if (!plaintextKey || typeof plaintextKey !== 'string' || !plaintextKey.trim()) {
      return { valid: false, reason: 'API key is required' };
    }

    const keyHash = hashApiKey(plaintextKey.trim());
    const cacheKey = KEYS.hash(keyHash);

    let metadata = null;
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        metadata = JSON.parse(cached);
      }
    } catch (err) {
      logger.warn('Redis lookup failed during API key validation', { errMessage: err.message });
    }

    if (!metadata) {
      const dbKey = await ApiKey.findByHash(keyHash);
      if (!dbKey) {
        return { valid: false, reason: 'Invalid API key' };
      }
      metadata = buildCachedMetadata(dbKey);
      if (metadata.status === 'active' && !isExpired(metadata.expiresAt)) {
        await cacheKeyMetadata(keyHash, metadata);
      }
    }

    if (metadata.status !== 'active') {
      await evictKeyCaches({ keyHash, id: metadata.id });
      return { valid: false, reason: `API key is ${metadata.status}` };
    }

    if (isExpired(metadata.expiresAt)) {
      await ApiKey.markExpired(metadata.id).catch((err) => {
        logger.warn('Failed to mark expired API key', { errMessage: err.message });
      });
      await evictKeyCaches({
        keyHash,
        id: metadata.id,
        consumerId: metadata.consumerId,
      });
      return { valid: false, reason: 'API key has expired' };
    }

    // Best-effort async usage tracking (non-blocking)
    if (ip) {
      ApiKey.recordUsage(metadata.id, ip).catch((err) => {
        logger.warn('Failed to record API key usage', { errMessage: err.message });
      });
    }
    if (endpoint || method) {
      KeyUsageLog.log({
        apiKeyId: metadata.id,
        endpoint,
        method,
        ipAddress: ip,
      }).catch((err) => {
        logger.warn('Failed to write key usage log', { errMessage: err.message });
      });
    }

    return {
      valid: true,
      key: {
        id: metadata.id,
        consumerId: metadata.consumerId,
        subscriptionId: metadata.subscriptionId,
        apiId: metadata.apiId,
        plan: metadata.plan,
        status: metadata.status,
      },
      user: {
        id: metadata.consumerId,
        email: null,
        name: metadata.name || null,
      },
    };
  },

  /**
   * Lists recent usage audit logs for a given API key.
   */
  async getKeyUsageLogs(id, { limit = 100, actorId, isAdmin = false } = {}) {
    const existing = await ApiKey.findById(id);
    if (!existing) {
      throw new AppError('API key not found', 404, 'KEY_NOT_FOUND');
    }
    if (!isAdmin && actorId && existing.consumer_id !== actorId) {
      throw new AppError('You do not have permission to view usage for this API key', 403, 'FORBIDDEN');
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    return KeyUsageLog.findByKey(id, safeLimit);
  },
};

module.exports = apiKeyService;
