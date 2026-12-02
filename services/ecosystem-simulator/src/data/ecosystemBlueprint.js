'use strict';

const config = require('../config/env');

function buildEcosystemBlueprint(mockProviderBase = config.mockProviderUrl) {
  return {
    developers: [
      {
        key: 'nimbus',
        email: 'dev.nimbus@apicircle.sim',
        organization: { name: 'Nimbus Cloud Labs', slug: 'nimbus-cloud-labs' },
        apis: [
          {
            name: 'Global Weather Pulse',
            slug: 'sim-weather',
            shortDescription: 'Real-time weather, 14-day forecasts, and severe alerts.',
            description: 'Simulated production weather API backed by mock-provider-service.',
            categorySlugHints: ['weather', 'geolocation', 'data'],
            tags: ['weather', 'forecast', 'climate'],
            upstreamPath: '/weather',
            version: 'v1',
            endpoints: [
              {
                method: 'GET',
                path: '/current',
                summary: 'Get current weather by city',
                description: 'Returns real-time temperature (°C and °F), humidity, wind speed, and sky condition for the requested city.',
                queryParameters: { city: 'London' },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-weather-api',
                    city: 'London',
                    observedAt: '2026-12-01T12:00:00.000Z',
                    temperatureC: 14,
                    temperatureF: 57.2,
                    condition: 'Partly Cloudy',
                    humidityPercent: 72,
                    windKph: 18,
                  },
                },
              },
              {
                method: 'GET',
                path: '/forecast',
                summary: 'Get multi-day weather forecast',
                description: 'Generates a daily high/low temperature and precipitation forecast for 1 to 14 days.',
                queryParameters: { city: 'Tokyo', days: 3 },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-weather-api',
                    city: 'Tokyo',
                    days: 3,
                    forecast: [
                      {
                        date: '2026-12-01',
                        highC: 22,
                        lowC: 18,
                        condition: 'Light Rain',
                        precipitationChance: 55,
                      },
                    ],
                  },
                },
              },
              {
                method: 'GET',
                path: '/alerts',
                summary: 'Get active regional weather alerts',
                description: 'Lists active weather advisories and severity levels for a region code.',
                queryParameters: { region: 'US-CA' },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-weather-api',
                    region: 'US-CA',
                    activeAlerts: [
                      {
                        id: 'alert-coastal-wind-01',
                        severity: 'moderate',
                        headline: 'Coastal Wind Advisory for US-CA',
                      },
                    ],
                  },
                },
              },
            ],
            docs: '# Global Weather Pulse\n\nQuery `/current?city=London` or `/forecast?city=Tokyo&days=5`.',
            plans: [
              { name: 'Free', slug: 'free', priceMonthly: 0, rateLimitPerSecond: 5, requestLimitMonthly: 5000 },
              { name: 'Pro', slug: 'pro', priceMonthly: 29, rateLimitPerSecond: 25, requestLimitMonthly: 100000 },
            ],
            sampleCalls: [
              { method: 'GET', path: '/current?city=London' },
              { method: 'GET', path: '/forecast?city=Tokyo&days=3' },
            ],
          },
          {
            name: 'GeoLocate Pro',
            slug: 'sim-geo',
            shortDescription: 'Forward/reverse geocoding and IP intelligence.',
            description: 'Simulated geolocation & IP lookup API.',
            categorySlugHints: ['geolocation', 'maps', 'weather'],
            tags: ['geolocation', 'geocoding', 'ip'],
            upstreamPath: '/geo',
            version: 'v1',
            endpoints: [
              {
                method: 'GET',
                path: '/geocode',
                summary: 'Convert address to coordinates',
                description: 'Resolves a city or street address into latitude, longitude, country code, and IANA timezone.',
                queryParameters: { address: 'London' },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-geo-api',
                    query: 'London',
                    lat: 51.5074,
                    lon: -0.1278,
                    country: 'GB',
                    timezone: 'Europe/London',
                  },
                },
              },
              {
                method: 'GET',
                path: '/reverse',
                summary: 'Reverse geocode lat/lon',
                description: 'Converts latitude and longitude coordinates into a formatted location string and country.',
                queryParameters: { lat: 37.7749, lon: -122.4194 },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-geo-api',
                    lat: 37.7749,
                    lon: -122.4194,
                    formattedAddress: 'Simulated Location (37.7749, -122.4194)',
                    country: 'US',
                  },
                },
              },
              {
                method: 'GET',
                path: '/ip/8.8.8.8',
                summary: 'Lookup IP geolocation',
                description: 'Returns city, region, country, and ASN metadata for an IPv4 address.',
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-geo-api',
                    ip: '8.8.8.8',
                    city: 'Mountain View',
                    region: 'California',
                    country: 'US',
                    asn: 'AS15169',
                  },
                },
              },
            ],
            docs: '# GeoLocate Pro\n\nPass `?address=San+Francisco` to `/geocode`.',
            plans: [
              { name: 'Starter', slug: 'starter', priceMonthly: 0, rateLimitPerSecond: 5, requestLimitMonthly: 3000 },
              { name: 'Business', slug: 'business', priceMonthly: 49, rateLimitPerSecond: 40, requestLimitMonthly: 250000 },
            ],
            sampleCalls: [
              { method: 'GET', path: '/geocode?address=London' },
              { method: 'GET', path: '/ip/8.8.8.8' },
            ],
          },
        ],
      },
      {
        key: 'quantai',
        email: 'dev.quantai@apicircle.sim',
        organization: { name: 'QuantAI Financial Systems', slug: 'quantai-systems' },
        apis: [
          {
            name: 'FinPulse Markets',
            slug: 'sim-finance',
            shortDescription: 'Live FX rates, stock quotes, and currency conversion.',
            description: 'Simulated financial market data and FX conversion API.',
            categorySlugHints: ['finance', 'fintech', 'payments'],
            tags: ['finance', 'fx', 'stocks'],
            upstreamPath: '/finance',
            version: 'v1',
            endpoints: [
              {
                method: 'GET',
                path: '/rates',
                summary: 'Get FX exchange rates',
                description: 'Fetches current foreign exchange rates relative to the specified base currency (USD, EUR, GBP, INR, JPY, CAD).',
                queryParameters: { base: 'USD' },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-finance-api',
                    base: 'USD',
                    rates: { USD: 1, EUR: 0.92, GBP: 0.79, INR: 84.35, JPY: 153.4 },
                  },
                },
              },
              {
                method: 'GET',
                path: '/quote',
                summary: 'Get equity quote by symbol',
                description: 'Retrieves latest stock price, daily percentage change, and market status for a ticker symbol.',
                queryParameters: { symbol: 'AAPL' },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-finance-api',
                    symbol: 'AAPL',
                    name: 'Apple Inc.',
                    price: 228.45,
                    changePercent: 1.12,
                    currency: 'USD',
                    marketStatus: 'open',
                  },
                },
              },
              {
                method: 'POST',
                path: '/convert',
                summary: 'Convert currency amount',
                description: 'Converts a monetary amount from one currency to another using live FX rates.',
                requestBodySchema: {
                  contentType: 'application/json',
                  example: { from: 'USD', to: 'EUR', amount: 100 },
                },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-finance-api',
                    from: 'USD',
                    to: 'EUR',
                    amount: 100,
                    rate: 0.92,
                    convertedAmount: 92,
                  },
                },
              },
            ],
            docs: '# FinPulse Markets\n\nQuery `/rates?base=USD` or POST `/convert`.',
            plans: [
              { name: 'Sandbox', slug: 'sandbox', priceMonthly: 0, rateLimitPerSecond: 4, requestLimitMonthly: 2000 },
              { name: 'Trading Pro', slug: 'trading-pro', priceMonthly: 99, rateLimitPerSecond: 50, requestLimitMonthly: 500000 },
            ],
            sampleCalls: [
              { method: 'GET', path: '/rates?base=USD' },
              { method: 'POST', path: '/convert', body: { from: 'USD', to: 'EUR', amount: 250 } },
            ],
          },
          {
            name: 'CircleMind AI',
            slug: 'sim-ai',
            shortDescription: 'Text completions, embeddings, and sentiment analysis.',
            description: 'Simulated AI inference API for NLP workloads.',
            categorySlugHints: ['ai', 'ml', 'ai-ml'],
            tags: ['ai', 'llm', 'embeddings'],
            upstreamPath: '/ai',
            version: 'v1',
            endpoints: [
              {
                method: 'POST',
                path: '/completions',
                summary: 'Generate text completions',
                description: 'Generates a simulated LLM completion for the provided prompt and model identifier, returning token usage stats.',
                requestBodySchema: {
                  contentType: 'application/json',
                  example: { prompt: 'Summarize API Circle gateway benefits', model: 'circle-llm-1' },
                },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-ai-api',
                    id: 'cmpl_a1b2c3d4e5f6',
                    model: 'circle-llm-1',
                    choices: [{ index: 0, text: 'Simulated AI response...', finishReason: 'stop' }],
                    usage: { promptTokens: 9, completionTokens: 12, totalTokens: 21 },
                  },
                },
              },
              {
                method: 'POST',
                path: '/embeddings',
                summary: 'Generate vector embeddings',
                description: 'Computes a deterministic 8-dimensional embedding vector for semantic search and clustering.',
                requestBodySchema: {
                  contentType: 'application/json',
                  example: { input: 'microservices api gateway', model: 'circle-embed-v1' },
                },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-ai-api',
                    model: 'circle-embed-v1',
                    dimensions: 8,
                    embedding: [0.125, -0.431, 0.882, -0.094, 0.512, -0.227, 0.341, -0.618],
                  },
                },
              },
              {
                method: 'POST',
                path: '/sentiment',
                summary: 'Analyze text sentiment',
                description: 'Classifies input text as positive, negative, or neutral with a normalized sentiment score from -1 to 1.',
                requestBodySchema: {
                  contentType: 'application/json',
                  example: { text: 'API Circle gateway is fast and reliable!' },
                },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-ai-api',
                    sentiment: 'positive',
                    score: 0.5,
                  },
                },
              },
            ],
            docs: '# CircleMind AI\n\nPOST JSON `{ "text": "..." }` to `/sentiment`.',
            plans: [
              { name: 'Free Tier', slug: 'free', priceMonthly: 0, rateLimitPerSecond: 3, requestLimitMonthly: 1500 },
              { name: 'Scale', slug: 'scale', priceMonthly: 79, rateLimitPerSecond: 30, requestLimitMonthly: 150000 },
            ],
            sampleCalls: [
              { method: 'POST', path: '/sentiment', body: { text: 'API Circle gateway is fast and reliable!' } },
              { method: 'POST', path: '/embeddings', body: { input: 'microservices api gateway' } },
            ],
          },
        ],
      },
      {
        key: 'devtools',
        email: 'dev.coreutils@apicircle.sim',
        organization: { name: 'CoreUtils Studio', slug: 'coreutils-studio' },
        apis: [
          {
            name: 'DevCore Utilities',
            slug: 'sim-utilities',
            shortDescription: 'UUID generation, SHA-256 hashing, and email validation.',
            description: 'Simulated developer utility microservices API.',
            categorySlugHints: ['utilities', 'developer-tools', 'devtools'],
            tags: ['utilities', 'uuid', 'crypto'],
            upstreamPath: '/utilities',
            version: 'v1',
            endpoints: [
              {
                method: 'POST',
                path: '/uuid',
                summary: 'Generate batch UUIDv4 identifiers',
                description: 'Generates between 1 and 25 cryptographically random UUIDv4 strings in a single call.',
                requestBodySchema: {
                  contentType: 'application/json',
                  example: { count: 3 },
                },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-utilities-api',
                    count: 3,
                    uuids: ['7f9c2d1e-4b6a-4c8d-9e1f-2a3b4c5d6e7f'],
                  },
                },
              },
              {
                method: 'POST',
                path: '/hash',
                summary: 'Compute SHA-256 / SHA-512 hash',
                description: 'Computes a cryptographic hex digest of the input string using sha256, sha512, or md5.',
                requestBodySchema: {
                  contentType: 'application/json',
                  example: { input: 'api-circle-payload', algorithm: 'sha256' },
                },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-utilities-api',
                    algorithm: 'sha256',
                    digest: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
                  },
                },
              },
              {
                method: 'POST',
                path: '/validate-email',
                summary: 'Validate email syntax & domain',
                description: 'Validates email format and extracts the normalized domain name.',
                requestBodySchema: {
                  contentType: 'application/json',
                  example: { email: 'builder@apicircle.dev' },
                },
                responseSchema: {
                  status: 200,
                  contentType: 'application/json',
                  example: {
                    provider: 'mock-utilities-api',
                    email: 'builder@apicircle.dev',
                    valid: true,
                    domain: 'apicircle.dev',
                  },
                },
              },
            ],
            docs: '# DevCore Utilities\n\nPOST `{ "count": 5 }` to `/uuid`.',
            plans: [
              { name: 'Free', slug: 'free', priceMonthly: 0, rateLimitPerSecond: 10, requestLimitMonthly: 10000 },
            ],
            sampleCalls: [
              { method: 'POST', path: '/uuid', body: { count: 3 } },
              { method: 'POST', path: '/validate-email', body: { email: 'builder@apicircle.dev' } },
            ],
          },
        ],
      },
    ],
    consumers: [
      { key: 'acme', email: 'consumer.acme@apicircle.sim', subscriptions: ['sim-weather', 'sim-geo', 'sim-utilities'] },
      { key: 'finbot', email: 'consumer.finbot@apicircle.sim', subscriptions: ['sim-finance', 'sim-ai'] },
      { key: 'mobileapp', email: 'consumer.mobile@apicircle.sim', subscriptions: ['sim-weather', 'sim-finance', 'sim-utilities'] },
    ],
    mockProviderBase,
  };
}

module.exports = { buildEcosystemBlueprint };
