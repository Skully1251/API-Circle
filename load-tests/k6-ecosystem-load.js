import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const gatewayBase = (__ENV.GATEWAY_URL || 'http://api-gateway:3000').replace(/\/+$/, '');
const manifestPath = __ENV.SIM_MANIFEST_PATH || '/scripts/seed-manifest.json';

let manifest = null;
try {
  manifest = JSON.parse(open(manifestPath));
} catch (_err) {
  manifest = null;
}

const targets = [];
if (manifest && Array.isArray(manifest.consumers)) {
  for (const consumer of manifest.consumers) {
    for (const cred of consumer.credentials || []) {
      for (const call of cred.sampleCalls || []) {
        targets.push({
          slug: cred.slug,
          version: cred.version,
          apiKey: cred.apiKey,
          method: call.method,
          path: call.path,
          body: call.body || null,
        });
      }
    }
  }
}

if (targets.length === 0 && __ENV.API_KEY) {
  targets.push({
    slug: __ENV.API_SLUG || 'sim-weather',
    version: __ENV.API_VERSION || 'v1',
    apiKey: __ENV.API_KEY,
    method: 'GET',
    path: '/current?city=London',
    body: null,
  });
}

const gatewayErrors = new Rate('gateway_unexpected_errors');
const gatewayLatency = new Trend('gateway_request_duration_ms');

export const options = {
  stages: [
    { duration: '15s', target: 10 },
    { duration: '30s', target: 25 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    gateway_unexpected_errors: ['rate<0.02'],
    http_req_duration: ['p(95)<500'],
  },
};

export default function () {
  if (targets.length === 0) {
    throw new Error('No API targets found. Run ecosystem-simulator seed first or pass API_KEY.');
  }

  const target = targets[Math.floor(Math.random() * targets.length)];
  const url = `${gatewayBase}/${target.slug}/${target.version}${target.path}`;
  const headers = {
    'x-api-circle-key': target.apiKey,
    'Content-Type': 'application/json',
  };

  const res =
    target.method === 'POST'
      ? http.post(url, JSON.stringify(target.body || {}), { headers })
      : http.get(url, { headers });

  gatewayLatency.add(res.timings.duration);

  // 200 OK or 429 Too Many Requests are both valid gateway outcomes under load
  const expected = res.status === 200 || res.status === 429;
  gatewayErrors.add(!expected);

  check(res, {
    'gateway returned 200 or 429': () => expected,
    'has rate limit headers': (r) => Boolean(r.headers['X-Ratelimit-Limit'] || r.headers['x-ratelimit-limit']),
  });

  sleep(0.2);
}
