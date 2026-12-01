'use strict';

const express = require('express');
const router = express.Router();

const CITY_WEATHER = {
  london: { tempC: 14, condition: 'Partly Cloudy', humidity: 72, windKph: 18 },
  tokyo: { tempC: 21, condition: 'Clear', humidity: 58, windKph: 11 },
  'new york': { tempC: 17, condition: 'Sunny', humidity: 52, windKph: 14 },
  mumbai: { tempC: 31, condition: 'Humid & Breezy', humidity: 78, windKph: 20 },
  sanfrancisco: { tempC: 16, condition: 'Coastal Fog', humidity: 80, windKph: 22 },
};

router.get('/current', (req, res) => {
  const city = String(req.query.city || 'London').trim();
  const base = CITY_WEATHER[city.toLowerCase()] || {
    tempC: 22,
    condition: 'Clear Sky',
    humidity: 60,
    windKph: 12,
  };

  return res.status(200).json({
    provider: 'mock-weather-api',
    city,
    observedAt: new Date().toISOString(),
    temperatureC: base.tempC,
    temperatureF: Number(((base.tempC * 9) / 5 + 32).toFixed(1)),
    condition: base.condition,
    humidityPercent: base.humidity,
    windKph: base.windKph,
  });
});

router.get('/forecast', (req, res) => {
  const city = String(req.query.city || 'London').trim();
  const days = Math.min(Math.max(Number(req.query.days || 5), 1), 14);
  const base = CITY_WEATHER[city.toLowerCase()] || { tempC: 22, condition: 'Clear' };

  const forecast = Array.from({ length: days }, (_, i) => {
    const date = new Date(Date.now() + i * 86400000).toISOString().slice(0, 10);
    return {
      date,
      highC: base.tempC + ((i % 3) + 1),
      lowC: base.tempC - ((i % 2) + 3),
      condition: i % 3 === 0 ? 'Light Rain' : base.condition,
      precipitationChance: i % 3 === 0 ? 55 : 15,
    };
  });

  return res.status(200).json({
    provider: 'mock-weather-api',
    city,
    days,
    forecast,
  });
});

router.get('/alerts', (req, res) => {
  const region = String(req.query.region || 'US-CA').trim();
  return res.status(200).json({
    provider: 'mock-weather-api',
    region,
    activeAlerts: [
      {
        id: 'alert-coastal-wind-01',
        severity: 'moderate',
        headline: `Coastal Wind Advisory for ${region}`,
        expiresAt: new Date(Date.now() + 6 * 3600000).toISOString(),
      },
    ],
  });
});

module.exports = router;
