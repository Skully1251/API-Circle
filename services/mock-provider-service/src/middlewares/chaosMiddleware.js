'use strict';

const chaosState = {
  unavailable: false,
  latencyMs: 0,
  errorRate: 0,
};

function getChaosState() {
  return { ...chaosState };
}

function setChaosState(next = {}) {
  if (typeof next.unavailable === 'boolean') chaosState.unavailable = next.unavailable;
  if (typeof next.latencyMs === 'number') chaosState.latencyMs = Math.max(0, next.latencyMs);
  if (typeof next.errorRate === 'number') {
    chaosState.errorRate = Math.min(1, Math.max(0, next.errorRate));
  }
  return getChaosState();
}

function resetChaosState() {
  chaosState.unavailable = false;
  chaosState.latencyMs = 0;
  chaosState.errorRate = 0;
  return getChaosState();
}

async function chaosMiddleware(req, res, next) {
  if (req.path === '/health' || req.path.startsWith('/admin/chaos')) {
    return next();
  }

  const queryDelay = Number(req.query.simulateDelayMs || 0);
  const delayMs = queryDelay > 0 ? Math.min(queryDelay, 15000) : chaosState.latencyMs;
  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  const forcedStatus = Number(req.query.simulateStatus || 0);
  if (forcedStatus >= 400 && forcedStatus < 600) {
    return res.status(forcedStatus).json({
      error: `Simulated upstream failure (${forcedStatus})`,
      code: 'SIMULATED_PROVIDER_ERROR',
    });
  }

  if (chaosState.unavailable) {
    return res.status(503).json({
      error: 'Mock provider is temporarily unavailable (chaos mode)',
      code: 'PROVIDER_UNAVAILABLE',
    });
  }

  if (chaosState.errorRate > 0 && Math.random() < chaosState.errorRate) {
    return res.status(502).json({
      error: 'Simulated intermittent upstream failure',
      code: 'SIMULATED_INTERMITTENT_ERROR',
    });
  }

  return next();
}

module.exports = {
  chaosMiddleware,
  getChaosState,
  setChaosState,
  resetChaosState,
};
