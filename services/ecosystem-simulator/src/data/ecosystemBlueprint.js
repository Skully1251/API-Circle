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
              { method: 'GET', path: '/current', summary: 'Get current weather by city' },
              { method: 'GET', path: '/forecast', summary: 'Get multi-day weather forecast' },
              { method: 'GET', path: '/alerts', summary: 'Get active regional weather alerts' },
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
              { method: 'GET', path: '/geocode', summary: 'Convert address to coordinates' },
              { method: 'GET', path: '/reverse', summary: 'Reverse geocode lat/lon' },
              { method: 'GET', path: '/ip/8.8.8.8', summary: 'Lookup IP geolocation' },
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
              { method: 'GET', path: '/rates', summary: 'Get FX exchange rates' },
              { method: 'GET', path: '/quote', summary: 'Get equity quote by symbol' },
              { method: 'POST', path: '/convert', summary: 'Convert currency amount' },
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
              { method: 'POST', path: '/completions', summary: 'Generate text completions' },
              { method: 'POST', path: '/embeddings', summary: 'Generate vector embeddings' },
              { method: 'POST', path: '/sentiment', summary: 'Analyze text sentiment' },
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
              { method: 'POST', path: '/uuid', summary: 'Generate batch UUIDv4 identifiers' },
              { method: 'POST', path: '/hash', summary: 'Compute SHA-256 / SHA-512 hash' },
              { method: 'POST', path: '/validate-email', summary: 'Validate email syntax & domain' },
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
