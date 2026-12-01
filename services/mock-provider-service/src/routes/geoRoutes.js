'use strict';

const express = require('express');
const router = express.Router();

const PLACES = {
  'san francisco': { lat: 37.7749, lon: -122.4194, country: 'US', timezone: 'America/Los_Angeles' },
  london: { lat: 51.5074, lon: -0.1278, country: 'GB', timezone: 'Europe/London' },
  tokyo: { lat: 35.6762, lon: 139.6503, country: 'JP', timezone: 'Asia/Tokyo' },
  mumbai: { lat: 19.076, lon: 72.8777, country: 'IN', timezone: 'Asia/Kolkata' },
};

router.get('/geocode', (req, res) => {
  const address = String(req.query.address || 'San Francisco').trim();
  const match = PLACES[address.toLowerCase()] || {
    lat: 40.7128,
    lon: -74.006,
    country: 'US',
    timezone: 'America/New_York',
  };

  return res.status(200).json({
    provider: 'mock-geo-api',
    query: address,
    ...match,
  });
});

router.get('/reverse', (req, res) => {
  const lat = Number(req.query.lat ?? 37.7749);
  const lon = Number(req.query.lon ?? -122.4194);
  if (Number.isNaN(lat) || Number.isNaN(lon)) {
    return res.status(400).json({ error: 'Valid lat and lon are required', code: 'INVALID_COORDS' });
  }

  return res.status(200).json({
    provider: 'mock-geo-api',
    lat,
    lon,
    formattedAddress: `Simulated Location (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
    country: 'US',
  });
});

router.get('/ip/:ip', (req, res) => {
  const ip = String(req.params.ip || '8.8.8.8');
  return res.status(200).json({
    provider: 'mock-geo-api',
    ip,
    city: 'Mountain View',
    region: 'California',
    country: 'US',
    asn: 'AS15169',
  });
});

module.exports = router;
