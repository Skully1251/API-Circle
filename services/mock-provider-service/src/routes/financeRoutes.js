'use strict';

const express = require('express');
const router = express.Router();

const USD_RATES = {
  USD: 1.0,
  EUR: 0.92,
  GBP: 0.79,
  INR: 84.35,
  JPY: 153.4,
  CAD: 1.39,
};

const STOCK_QUOTES = {
  AAPL: { name: 'Apple Inc.', price: 228.45, changePercent: 1.12 },
  GOOGL: { name: 'Alphabet Inc.', price: 179.8, changePercent: 0.85 },
  MSFT: { name: 'Microsoft Corp.', price: 421.3, changePercent: -0.34 },
  NVDA: { name: 'NVIDIA Corp.', price: 138.6, changePercent: 2.41 },
};

router.get('/rates', (req, res) => {
  const base = String(req.query.base || 'USD').toUpperCase();
  const baseRate = USD_RATES[base];
  if (!baseRate) {
    return res.status(400).json({ error: `Unsupported base currency: ${base}`, code: 'UNSUPPORTED_CURRENCY' });
  }

  const rates = {};
  for (const [currency, usdVal] of Object.entries(USD_RATES)) {
    rates[currency] = Number((usdVal / baseRate).toFixed(4));
  }

  return res.status(200).json({
    provider: 'mock-finance-api',
    base,
    timestamp: new Date().toISOString(),
    rates,
  });
});

router.get('/quote', (req, res) => {
  const symbol = String(req.query.symbol || 'AAPL').toUpperCase();
  const quote = STOCK_QUOTES[symbol] || {
    name: `${symbol} Corp.`,
    price: 100.0,
    changePercent: 0.0,
  };

  return res.status(200).json({
    provider: 'mock-finance-api',
    symbol,
    ...quote,
    currency: 'USD',
    marketStatus: 'open',
    timestamp: new Date().toISOString(),
  });
});

router.post('/convert', (req, res) => {
  const from = String(req.body?.from || 'USD').toUpperCase();
  const to = String(req.body?.to || 'EUR').toUpperCase();
  const amount = Number(req.body?.amount ?? 100);

  if (!USD_RATES[from] || !USD_RATES[to] || Number.isNaN(amount) || amount < 0) {
    return res.status(400).json({ error: 'Invalid currency conversion parameters', code: 'INVALID_CONVERSION' });
  }

  const rate = USD_RATES[to] / USD_RATES[from];
  return res.status(200).json({
    provider: 'mock-finance-api',
    from,
    to,
    amount,
    rate: Number(rate.toFixed(6)),
    convertedAmount: Number((amount * rate).toFixed(2)),
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
