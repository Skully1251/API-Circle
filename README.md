# API Circle

**API Circle** is a centralized API marketplace, high-throughput API gateway, and lifecycle management platform built on the **PERN stack (PostgreSQL 16, Express 4, React 18, Node.js 22)**. It mediates between **API Providers** and **API Consumers**, providing API discovery, self-service dual-token credential issuance, subscription & quota management, distributed Token Bucket rate limiting, encrypted provider credential injection, reverse proxying, real-time usage metering, analytics, and notifications.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Microservices & Infrastructure Topology](#microservices--infrastructure-topology)
- [Request Processing Pipeline (Data Plane)](#request-processing-pipeline-data-plane)
- [Security Architecture](#security-architecture)
- [Database & Caching Design](#database--caching-design)
- [Quick Start (Docker Compose)](#quick-start-docker-compose)
- [Simulated Ecosystem & Load Testing](#simulated-ecosystem--load-testing)
- [Local Development & Testing](#local-development--testing)
- [REST API Reference](#rest-api-reference)
- [Project Structure](#project-structure)
- [Additional Documentation](#additional-documentation)

---

## Architecture Overview

API Circle is organized into three architectural planes to isolate hot-path proxy traffic from control-plane management and asynchronous telemetry:

1. **Data Plane (Runtime):**
   - **Tier 1 — Edge NGINX (`nginx:1.27-alpine`, Port `80`):** Public reverse proxy providing IP-based flood protection (`limit_req_zone` at `20r/s`, `burst=40 nodelay`) and routing `/api/`, `/api-keys`, and `/health` to `api-gateway:3000`, while serving the React portal (`frontend:80`) on `/`.
   - **Tier 2 — Application API Gateway (`api-gateway`, Port `3000`):** Handles Control Plane reverse-proxying (`/api/v1/*`, `/api-keys`) and Data Plane traffic (`/:slug/:version/*`). Performs SHA-256 API key validation, subscription checks, atomic Redis Lua Token Bucket rate limiting, monthly quota enforcement, upstream provider secret injection, response streaming, and non-blocking Kafka telemetry emission—with **zero synchronous PostgreSQL queries** on the hot path.
2. **Control Plane (Management & Lifecycle):**
   - Domain-isolated Node.js/Express microservices (`3001`–`3008`) backing the React 18 + Vite developer portal (`frontend`, Port `5173`).
3. **Analytics & Async Messaging Plane:**
   - **Apache Kafka 3.8 (KRaft mode):** High-throughput event streaming (`api.usage.events`) for usage metering and latency/error analytics.
   - **RabbitMQ 3:** Direct RPC validation (`api-key.validate`) and durable background task queues (`notification.dispatch`).

```text
[ Client / SDK / Browser ]
           │ HTTP/HTTPS
           ▼
[ NGINX Edge Proxy (Port 80) ]
     ├── / ──────────────────────────────► [ React Frontend (Port 5173 -> 80) ]
     └── /api/, /api-keys, /health ──────► [ api-gateway (Port 3000) ]
                                                 │
        ┌────────────────────────────────────────┴────────────────────────────────────────┐
        │ Data Plane (/:slug/:version/*)                                                  │ Control Plane (/api/v1/*)
        ▼                                                                                 ▼
[ Redis 7 (Keys, Routes, Token Bucket Lua, Quotas) ]                           [ Microservices (Ports 3001–3008) ]
        │                                                                                 │
        ├─► [ Upstream Provider APIs ]                                                    ├─► [ PostgreSQL 16 (Logical Schemas) ]
        └─► [ Kafka: api.usage.events ] ──► [ analytics-service ]                         ├─► [ RabbitMQ (RPC & Task Queues) ]
                                                                                          └─► [ Redis 7 (Cache & Blacklist) ]
```

---

## Microservices & Infrastructure Topology

### Application Services

| Service | Port | Responsibility | Primary Storage / Messaging |
|---|---|---|---|
| `frontend` | `5173` (host) / `80` (container) | React 18 + Vite 6 developer & consumer portal | Consumes `/api/v1/*` via NGINX/Gateway |
| `api-gateway` | `3000` | Data Plane proxy, auth verification, Redis Lua rate limiter, quota check, secret injection, Control Plane reverse proxy | Redis 7, Kafka producer (`api.usage.events`) |
| `auth-service` | `3001` | Identity, bcrypt passwords, JWT issuance, RBAC roles & permissions, refresh token rotation/reuse detection | PostgreSQL (`auth` schema), Redis (token blacklist) |
| `user-service` | `3002` | User profiles, provider/consumer profiles, organizations, team memberships, account settings | PostgreSQL (`users` schema), RabbitMQ RPC client |
| `admin-service` | `3003` | Platform administration, moderation, security audit | PostgreSQL, RabbitMQ |
| `api-catalog-service` | `3004` | API registration, semantic versions, endpoints, docs, AES-256-GCM encrypted provider configs, categories | PostgreSQL (`catalog` schema), Redis (`catalog:route:*`) |
| `analytics-service` | `3005` | Telemetry ingestion, aggregated metrics (volume, error rates, p50/p95/p99 latency) | PostgreSQL (`analytics`), Redis, Kafka consumer |
| `notification-service` | `3006` | Reusable templates, notification inbox, email delivery tracking, quota alerts (80% / 100%) | PostgreSQL (`notifications` schema), RabbitMQ worker |
| `subscription-service` | `3007` | Pricing plans, consumer subscriptions, period usage quotas, subscription history | PostgreSQL (`subscriptions` schema), Redis, RabbitMQ |
| `api-key-service` | `3008` | Dual-token key generation, SHA-256 hash storage, rotation, revocation | PostgreSQL (`api_keys` schema), Redis, RabbitMQ RPC server |

### Infrastructure Backing Services

| Component | Image | Port(s) | Purpose |
|---|---|---|---|
| `nginx` | `nginx:1.27-alpine` | `80` | Edge reverse proxy & coarse IP rate limiting |
| `postgres` | `postgres:16-alpine` | `5432` | Relational store (`api_circle` DB, schema-per-service) |
| `redis` | `redis:7-alpine` | `6379` (internal) | Hot route/key cache, Token Bucket Lua, quota counters, blacklists |
| `kafka` | `apache/kafka:3.8.0` | `9092` (internal) | KRaft-mode usage telemetry streaming |
| `rabbitmq` | `rabbitmq:3-management` | `5672`, `15672` (UI) | RPC validation (`api-key.validate`) & task queues (`notification.dispatch`) |

---

## Request Processing Pipeline (Data Plane)

Every Data Plane request (`/:slug/:version/*`) flows through a 13-step pipeline on `api-gateway`:

1. **Edge Ingress:** NGINX terminates the connection, applies IP flood limits (`20r/s`, `burst=40`), and forwards to `api-gateway:3000`.
2. **Correlation ID:** Gateway attaches or generates an `x-correlation-id` UUIDv4 header.
3. **Route Resolution:** Parses the target API `slug` and `version` from the request path (e.g., `/weather/v1/forecast`).
4. **Credential Extraction:** Extracts the API key from `x-api-circle-key` (or `x-api-key`).
5. **Key Hashing:** Computes the SHA-256 digest of the plaintext key.
6. **Cache Lookup:** Fetches key metadata from Redis (`apikey:hash:{sha256}`); rejects missing keys with `401 Unauthorized`.
7. **Subscription Verification:** Verifies that both the key and its associated subscription are `active`.
8. **Distributed Rate Limiting:** Executes an atomic Redis Lua Token Bucket script against `ratelimit:tb:{subscriptionId}`. Exhausted buckets return `429 Too Many Requests` with `Retry-After`.
9. **Quota Enforcement:** Evaluates the monthly quota counter in Redis (`sub:quota:{subscriptionId}`); exceeded quotas return `403 Forbidden`.
10. **Provider Resolution:** Resolves the upstream base URL and decrypted authentication config from Redis (`catalog:route:{slug}:{version}`).
11. **Provider Proxying:** Forwards the request stream to the upstream provider with injected credentials (Bearer token, API key, or Basic auth).
12. **Response Streaming:** Streams the upstream response back to the client with `X-RateLimit-*` headers.
13. **Asynchronous Metering:** Non-blockingly publishes an `ApiInvokedEvent` to Kafka topic `api.usage.events`.

---

## Security Architecture

- **Dual-Token API Keys:** Keys use the format `ac_live_<prefix>_<secret>`. Plaintext keys are returned **once** upon creation and are never persisted. Only `key_prefix` (for display) and the **SHA-256 hash** (`key_hash`) are stored in PostgreSQL and cached in Redis. Revocation immediately updates PostgreSQL and evicts `apikey:hash:{sha256}` from Redis.
- **Provider Credential Encryption:** Upstream provider credentials in `catalog.provider_configs.auth_config` are encrypted at rest using **AES-256-GCM** with 128-bit authentication tags.
- **SSRF & Input Defense:** Provider target URLs are validated against allowed protocols (`https://` in production) and restricted private/link-local IP ranges (`127.0.0.1`, `169.254.169.254`, `10.0.0.0/8`, etc.).
- **Zero Raw Secrets in Logs:** Raw API keys, passwords, provider secrets, and `Authorization` headers are never logged, and structured error responses (`{ "error": "...", "code": "..." }`) never expose stack traces.

---

## Database & Caching Design

### Database-per-Service (Logical Schemas)

A single PostgreSQL 16 instance (`api_circle`) hosts logically isolated schemas. Microservices never share database connections or execute cross-schema `JOIN`s; cross-service references are stored as bare `UUID` columns without foreign key constraints.

- `auth`: `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `refresh_tokens`, `email_verifications`, `password_resets`
- `users`: `organizations`, `organization_members`, `user_profiles`, `provider_profiles`, `consumer_profiles`, `account_settings`
- `catalog`: `categories`, `apis`, `api_tags`, `api_versions`, `api_endpoints`, `api_documentation`, `provider_configs`
- `subscriptions`: `plans`, `consumer_subscriptions`, `usage_quotas`, `subscription_history`
- `api_keys`: `api_keys`, `key_usage_log`
- `notifications`: `notification_templates`, `notifications`, `email_deliveries`, `notification_preferences`

### Redis Key Schema

| Key Pattern | Type | TTL | Purpose |
|---|---|---|---|
| `apikey:hash:{sha256}` | String (JSON) | `300s` | Cached key & subscription metadata |
| `catalog:route:{slug}:{version}` | String (JSON) | `600s` | Upstream provider target URL & auth config |
| `ratelimit:tb:{subscriptionId}` | Hash | `60s` | Token Bucket state (`tokens`, `last_updated`) |
| `sub:quota:{subscriptionId}` | String (Int) | `35d` | Atomic monthly request counter |
| `auth:blacklist:{tokenHash}` | String | JWT expiry | Revoked access/refresh tokens |
| `user:profile:{userId}` | String (JSON) | `600s` | Cached user profile |
| `notif:unread:{userId}` | String (Int) | `120s` | Unread notification count |

---

## Quick Start (Docker Compose)

### Prerequisites

- **Docker** and **Docker Compose** (v2+)
- **Node.js 22+** (optional, for running individual services or tests locally)

### 1. Start the Full Stack

```bash
docker compose up --build
```

Once running, the platform is accessible at:

- **Web Portal (via NGINX):** `http://localhost`
- **Frontend (direct):** `http://localhost:5173`
- **API Gateway:** `http://localhost:3000` (health check: `GET http://localhost:3000/health`)
- **RabbitMQ Management UI:** `http://localhost:15672` (default credentials: `guest` / `guest`)
- **PostgreSQL:** `localhost:5432` (`db: api_circle`, `user: api_circle`, `password: api_circle_dev`)

### 2. Run Database Migrations & Seeds

If a service requires manual migration or role seeding in your environment, run from within the respective service directory:

```bash
cd services/auth-service
npm run migrate
npm run seed
```

---

## Simulated Ecosystem & Load Testing

API Circle includes an isolated `simulation` Docker Compose profile featuring a mock upstream provider (`mock-provider-service` on port `3010`), an automated ecosystem seeder & test runner (`ecosystem-simulator`), and a **k6** load test (`load-tests/k6-ecosystem-load.js`).

```powershell
# 1. Start the mock provider and seed realistic providers, consumers, plans, and API keys
docker compose --profile simulation up -d --build mock-provider-service
docker compose --profile simulation run --rm ecosystem-simulator

# 2. Run the k6 load test against api-gateway using the generated seed manifest
docker compose --profile simulation run --rm k6
```

See [load-tests/README.md](load-tests/README.md) for local k6 execution instructions.

---

## Local Development & Testing

All Node.js microservices use CommonJS on `node:22-alpine` and Node's built-in test runner (`node --test`).

### Run Unit Tests for a Service

```bash
cd services/api-gateway
npm install
npm test
```

### Run Ecosystem Simulator Test Suites

```bash
cd services/ecosystem-simulator
npm run test:unit
npm run test:e2e
npm run test:failure
npm run test:all
```

### Run Frontend Locally

```bash
cd services/frontend
npm install
npm run dev
```

---

## REST API Reference

All Control Plane endpoints are exposed through `api-gateway` (`http://localhost:3000` or via NGINX at `http://localhost`):

- **Auth (`3001`):** `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/verify-email`, `POST /api/v1/auth/reset-password`
- **Users & Orgs (`3002`):** `GET /api/v1/users/me`, `GET/PUT /api/v1/users/:id/profile`, `POST /api/v1/organizations`, `GET/POST /api/v1/organizations/:id/members`
- **Admin (`3003`):** `/api/v1/admin/*`
- **API Catalog (`3004`):** `GET/POST /api/v1/apis`, `GET/PUT /api/v1/apis/:id`, `POST /api/v1/apis/:id/versions`, `POST /api/v1/apis/:id/endpoints`, `PUT /api/v1/apis/:id/provider-config`, `GET /api/v1/marketplace/categories`
- **Analytics (`3005`):** `GET /api/v1/analytics/apis/:apiId/usage`, `GET /api/v1/analytics/consumers/:consumerId/usage`
- **Notifications (`3006`):** `POST /api/v1/notifications`, `GET /api/v1/notifications/user/:userId`, `PUT /api/v1/notifications/:id/read`, `PUT /api/v1/notifications/preferences`
- **Subscriptions (`3007`):** `GET/POST /api/v1/apis/:apiId/plans`, `POST /api/v1/subscriptions`, `GET /api/v1/subscriptions/consumer/:consumerId`, `POST /api/v1/subscriptions/:id/cancel`, `GET /api/v1/subscriptions/:id/quota`
- **API Keys (`3008`):** `POST /api-keys`, `GET /api-keys/consumer/:consumerId`, `DELETE /api-keys/:id` (also mounted under `/api/v1/api-keys`)

---

## Project Structure

```text
API Circle/
├── docker-compose.yaml            # Full PERN + Kafka + RabbitMQ + NGINX + simulation stack
├── AGENT.md                       # Architecture & engineering conventions
├── hld.html                       # High-Level Design architecture document
├── lld.html                       # Low-Level Design architecture document
├── docs.css                       # Stylesheet for HLD/LLD HTML docs
├── load-tests/
│   ├── k6-ecosystem-load.js       # k6 load test script
│   └── README.md                  # Load testing instructions
└── services/
    ├── frontend/                  # React 18 + Vite 6 web portal
    ├── api-gateway/               # Data Plane proxy & Control Plane reverse proxy
    ├── auth-service/              # Authentication, JWTs & RBAC
    ├── user-service/              # User & organization management
    ├── admin-service/             # Platform administration & auditing
    ├── api-catalog-service/       # API registry, versioning, docs & provider configs
    ├── analytics-service/         # Kafka telemetry consumer & metrics API
    ├── notification-service/      # RabbitMQ notification worker & templates
    ├── subscription-service/      # Plans, subscriptions & quota tracking
    ├── api-key-service/           # Dual-token API key lifecycle & RabbitMQ RPC server
    ├── mock-provider-service/     # Isolated mock upstream provider (simulation profile)
    └── ecosystem-simulator/       # Seeder, unit, E2E & failure test suite (simulation profile)
```

---

## Additional Documentation

- [AGENT.md](AGENT.md) — Detailed system architecture, schema ownership, messaging patterns, and coding conventions.
- [hld.html](hld.html) — High-Level Design (HLD) documentation.
- [lld.html](lld.html) — Low-Level Design (LLD) documentation.
- [load-tests/README.md](load-tests/README.md) — k6 load testing guide.
