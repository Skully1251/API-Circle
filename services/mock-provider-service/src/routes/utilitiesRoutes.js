'use strict';

const express = require('express');
const crypto = require('crypto');
const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/uuid', (req, res) => {
  const count = Math.min(Math.max(Number(req.body?.count || 1), 1), 25);
  const uuids = Array.from({ length: count }, () => crypto.randomUUID());
  return res.status(200).json({
    provider: 'mock-utilities-api',
    count,
    uuids,
  });
});

router.post('/hash', (req, res) => {
  const input = String(req.body?.input || '');
  const algorithm = ['sha256', 'sha512', 'md5'].includes(req.body?.algorithm)
    ? req.body.algorithm
    : 'sha256';

  if (!input) {
    return res.status(400).json({ error: 'Input string is required', code: 'VALIDATION_ERROR' });
  }

  const digest = crypto.createHash(algorithm).update(input).digest('hex');
  return res.status(200).json({
    provider: 'mock-utilities-api',
    algorithm,
    digest,
  });
});

router.post('/validate-email', (req, res) => {
  const email = String(req.body?.email || '').trim();
  const valid = EMAIL_REGEX.test(email);
  return res.status(200).json({
    provider: 'mock-utilities-api',
    email,
    valid,
    domain: valid ? email.split('@')[1].toLowerCase() : null,
  });
});

module.exports = router;
