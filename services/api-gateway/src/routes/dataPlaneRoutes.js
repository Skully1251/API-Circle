'use strict';

const express = require('express');
const extractCredential = require('../middlewares/extractCredential');
const keyValidator = require('../middlewares/keyValidator');
const rateLimiter = require('../middlewares/rateLimiter');
const quotaChecker = require('../middlewares/quotaChecker');
const { handleDataPlaneProxy } = require('../controllers/proxyController');

const router = express.Router();

// ─── Data Plane Middleware Chain (AGENT.md Steps 4–13) ───
//
//  Step 4:  extractCredential  — extract API key from headers
//  Step 5:  keyValidator        — SHA-256 hash the key
//  Step 6:  keyValidator        — Redis cache lookup (apikey:hash:{sha256})
//  Step 7:  keyValidator        — subscription verification
//  Step 8:  rateLimiter         — Token Bucket Lua script
//  Step 9:  quotaChecker        — monthly quota enforcement
//  Steps 10-13: handleDataPlaneProxy (controller)

const dataPlanePipeline = [
  extractCredential,
  keyValidator,
  rateLimiter,
  quotaChecker,
  handleDataPlaneProxy,
];

// Match /:slug/:version/anything  (e.g. /weather/v1/forecast)
router.all('/:slug/:version/*', ...dataPlanePipeline);

// Match /:slug/:version  (e.g. /weather/v1) without trailing path
router.all('/:slug/:version', ...dataPlanePipeline);

module.exports = router;
