'use strict';

const express = require('express');
const analyticsController = require('../controllers/analyticsController');

const router = express.Router();

// Internal telemetry batch ingestion endpoint (fallback/testing without Kafka)
router.post('/analytics/events', analyticsController.ingestEventsInternal);

module.exports = router;
