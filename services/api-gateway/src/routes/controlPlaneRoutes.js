'use strict';

const express = require('express');
const config = require('../config/env');
const { proxyToService } = require('../services/proxyService');

const router = express.Router();

// ─── Control Plane Route Map ───
// Maps incoming path prefixes to the backend microservice responsible for
// that domain. The gateway reverse-proxies these requests transparently
// (raw body piped through, no body parsing, no data-plane middleware).
//
// Ordering: more-specific prefixes first, then shorter ones.

const SERVICE_MAP = [
  // Auth Service (Port 3001)
  { prefix: '/api/v1/auth',           target: () => config.services.auth },

  // User Service (Port 3002)
  { prefix: '/api/v1/users',          target: () => config.services.user },
  { prefix: '/api/v1/organizations',  target: () => config.services.user },

  // Admin Service (Port 3003)
  { prefix: '/api/v1/admin',          target: () => config.services.admin },

  // Subscription Service (Port 3007) — more-specific /api/v1/apis/:apiId/plans before /api/v1/apis
  { prefix: '/api/v1/apis/:apiId/plans', target: () => config.services.subscription },
  { prefix: '/api/v1/subscriptions',      target: () => config.services.subscription },
  { prefix: '/api/v1/plans',              target: () => config.services.subscription },

  // API Catalog Service (Port 3004)
  { prefix: '/api/v1/apis',               target: () => config.services.catalog },
  { prefix: '/api/v1/marketplace',        target: () => config.services.catalog },

  // Analytics Service (Port 3005)
  { prefix: '/api/v1/analytics',          target: () => config.services.analytics },

  // Notification Service (Port 3006)
  { prefix: '/api/v1/notifications',      target: () => config.services.notification },

  // API Key Service (Port 3008)
  { prefix: '/api/v1/api-keys',       target: () => config.services.apiKey },
  { prefix: '/api-keys',              target: () => config.services.apiKey },
];

// Register a catch-all reverse proxy handler for each control-plane prefix
for (const { prefix, target } of SERVICE_MAP) {
  router.use(prefix, (req, res, next) => {
    proxyToService(req, res, target()).catch(next);
  });
}

module.exports = router;
