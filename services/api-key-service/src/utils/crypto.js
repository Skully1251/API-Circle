'use strict';

const crypto = require('crypto');

const KEY_PREFIX_HEADER = 'ac_live_';

/**
 * Generates a dual-token API key in the format:
 *   ac_live_<12-char-prefix>_<48-char-secret>
 *
 * Returns:
 * - plaintextKey: returned to the consumer ONCE and never persisted
 * - keyPrefix: 12-char visible identifier stored in DB (fits VARCHAR(12))
 * - keyHash: SHA-256 hex digest of the full plaintextKey
 */
function generateApiKey() {
  const prefixToken = crypto.randomBytes(6).toString('hex'); // 12 chars
  const secretToken = crypto.randomBytes(24).toString('hex'); // 48 chars
  const plaintextKey = `${KEY_PREFIX_HEADER}${prefixToken}_${secretToken}`;
  const keyPrefix = plaintextKey.slice(0, 12);
  const keyHash = hashApiKey(plaintextKey);

  return { plaintextKey, keyPrefix, keyHash };
}

/**
 * Computes the SHA-256 hex digest of a plaintext API key.
 * @param {string} plaintextKey
 * @returns {string}
 */
function hashApiKey(plaintextKey) {
  return crypto.createHash('sha256').update(plaintextKey).digest('hex');
}

module.exports = {
  generateApiKey,
  hashApiKey,
};
