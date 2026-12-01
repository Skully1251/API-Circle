'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const {
  chaosMiddleware,
  getChaosState,
  setChaosState,
  resetChaosState,
} = require('./middlewares/chaosMiddleware');
const { verifyInjectedProviderAuth } = require('./middlewares/providerAuth');

const weatherRoutes = require('./routes/weatherRoutes');
const financeRoutes = require('./routes/financeRoutes');
const aiRoutes = require('./routes/aiRoutes');
const utilitiesRoutes = require('./routes/utilitiesRoutes');
const geoRoutes = require('./routes/geoRoutes');

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '256kb' }));

app.get('/health', (_req, res) => {
  res.status(200).json({
    service: 'mock-provider-service',
    status: 'ok',
    chaos: getChaosState(),
  });
});

// Chaos control endpoints for failure simulation tests
app.get('/admin/chaos', (_req, res) => {
  res.status(200).json(getChaosState());
});

app.post('/admin/chaos', (req, res) => {
  const updated = setChaosState(req.body || {});
  res.status(200).json(updated);
});

app.post('/admin/chaos/reset', (_req, res) => {
  res.status(200).json(resetChaosState());
});

// Apply chaos & optional injected provider-auth verification to domain APIs
app.use(chaosMiddleware);
app.use(verifyInjectedProviderAuth);

app.use('/weather', weatherRoutes);
app.use('/finance', financeRoutes);
app.use('/ai', aiRoutes);
app.use('/utilities', utilitiesRoutes);
app.use('/geo', geoRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'Mock provider endpoint not found', code: 'NOT_FOUND' });
});

module.exports = app;
