import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Compass,
  Cpu,
  KeyRound,
  Lock,
  Server,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { catalogService } from '../services/catalogService';
import { useAuth } from '../context/AuthContext';

const FALLBACK_CATEGORIES = [
  {
    id: 'ai-ml',
    name: 'AI & Machine Learning',
    slug: 'ai-ml',
    description: 'Inference endpoints, embeddings, vision, and NLP pipelines.',
  },
  {
    id: 'fintech',
    name: 'Payments & FinTech',
    slug: 'fintech',
    description: 'Real-time FX rates, ledger webhooks, and KYC verification APIs.',
  },
  {
    id: 'weather-geo',
    name: 'Weather & Geolocation',
    slug: 'weather-geo',
    description: 'Global forecasts, geocoding, routing, and elevation data.',
  },
  {
    id: 'communications',
    name: 'Communications',
    slug: 'communications',
    description: 'Transactional email, SMS dispatch, and programmable voice.',
  },
  {
    id: 'devtools',
    name: 'Developer Tools',
    slug: 'devtools',
    description: 'Code analysis, PDF rendering, screenshots, and CI webhooks.',
  },
  {
    id: 'data-enrichment',
    name: 'Data & Analytics',
    slug: 'data-enrichment',
    description: 'Company intelligence, market feeds, and telemetry streams.',
  },
];

export default function LandingPage() {
  const { isAuthenticated, user } = useAuth();
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES);
  const [isLiveCatalog, setIsLiveCatalog] = useState(false);

  useEffect(() => {
    let active = true;
    catalogService
      .listCategories()
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data?.items) && data.items.length > 0) {
          setCategories(data.items);
          setIsLiveCatalog(true);
        }
      })
      .catch(() => {
        // Keep fallback preview categories when catalog service is offline
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      {/* ─── Hero Section ─── */}
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <div className="hero-badge">
              <Zap size={14} />
              <span>Sub-5ms Data Plane &bull; Distributed Microservices</span>
            </div>

            <h1 className="hero-title">
              One Unified Gateway for{' '}
              <span className="gradient-text">Every API</span>
            </h1>

            <p className="hero-subtitle">
              API Circle is a centralized API marketplace, high-throughput
              gateway, and lifecycle platform connecting API Providers and
              Consumers with dual-token credentials, Redis Token Bucket rate
              limiting, and real-time Kafka telemetry.
            </p>

            <div className="hero-cta">
              <Link to="/catalog" className="btn btn-primary btn-lg">
                <Compass size={18} />
                <span>Explore Categories</span>
                <ArrowRight size={17} />
              </Link>

              {isAuthenticated ? (
                <div className="btn btn-secondary btn-lg">
                  <CheckCircle2 size={18} color="#34d399" />
                  <span>Signed in as {user.email}</span>
                </div>
              ) : (
                <>
                  <Link to="/signup" className="btn btn-secondary btn-lg">
                    Get Started Free
                  </Link>
                  <Link to="/login" className="btn btn-ghost btn-lg">
                    Sign In
                  </Link>
                </>
              )}
            </div>

            <div className="hero-metrics">
              <div>
                <div className="metric-value">&lt; 5ms</div>
                <div className="metric-label">p99.99 Gateway Overhead</div>
              </div>
              <div>
                <div className="metric-value">9 Services</div>
                <div className="metric-label">Isolated Domain Planes</div>
              </div>
              <div>
                <div className="metric-value">SHA-256</div>
                <div className="metric-label">Dual-Token Key Security</div>
              </div>
            </div>
          </div>

          <div className="gateway-card" aria-label="Gateway request pipeline">
            <div className="gateway-card-header">
              <div className="window-dots">
                <span className="window-dot" style={{ background: '#ef4444' }} />
                <span className="window-dot" style={{ background: '#f59e0b' }} />
                <span className="window-dot" style={{ background: '#10b981' }} />
              </div>
              <span>api-gateway :3000 &rarr; hot-path</span>
            </div>
            <pre className="gateway-code">
              <code>
                <span className="code-comment">
                  # 1. Consumer sends request through NGINX &rarr; Gateway
                </span>
                {'\n'}
                <span className="code-accent">GET</span> /weather/v1/forecast
                {'\n'}
                <span className="code-key">x-api-circle-key:</span>{' '}
                <span className="code-string">
                  ac_live_7b9a1c2d_3f8e9a2b...
                </span>
                {'\n\n'}
                <span className="code-comment">
                  # 2. Zero PostgreSQL queries on hot path (Redis Lua)
                </span>
                {'\n'}
                <span className="code-key">apikey:hash:&#123;sha256&#125;</span>{' '}
                &rarr; <span className="code-string">active</span>
                {'\n'}
                <span className="code-key">ratelimit:tb:&#123;subId&#125;</span>{' '}
                &rarr; <span className="code-string">allowed (99 left)</span>
                {'\n'}
                <span className="code-key">catalog:route:weather:v1</span>{' '}
                &rarr; <span className="code-string">AES-256-GCM injected</span>
                {'\n\n'}
                <span className="code-comment">
                  # 3. Stream response + emit async Kafka telemetry
                </span>
                {'\n'}
                <span className="code-accent">HTTP/1.1 200 OK</span> &bull;{' '}
                <span className="code-string">api.usage.events</span>
              </code>
            </pre>
          </div>
        </div>
      </section>

      {/* ─── Platform Capabilities ─── */}
      <section id="features" className="section">
        <div className="container">
          <div className="section-header">
            <div className="section-eyebrow">Platform Capabilities</div>
            <h2 className="section-title">
              Built for High-Throughput API Operations
            </h2>
            <p className="section-desc">
              Every layer of API Circle separates runtime proxying from control
              plane management so your APIs stay fast, observable, and secure.
            </p>
          </div>

          <div className="card-grid-3">
            <article className="feature-card">
              <div className="icon-box">
                <KeyRound size={20} />
              </div>
              <h3 className="card-title">Dual-Token API Keys</h3>
              <p className="card-text">
                Plaintext keys are shown once at issuance. Only the visible
                prefix and SHA-256 hash are stored, with instant Redis cache
                eviction on revocation.
              </p>
            </article>

            <article className="feature-card">
              <div className="icon-box cyan">
                <Cpu size={20} />
              </div>
              <h3 className="card-title">Atomic Lua Rate Limiting</h3>
              <p className="card-text">
                Distributed Token Bucket evaluation and monthly quota counters
                execute atomically in Redis Lua in a single round-trip without
                database locks.
              </p>
            </article>

            <article className="feature-card">
              <div className="icon-box emerald">
                <Lock size={20} />
              </div>
              <h3 className="card-title">Encrypted Provider Secrets</h3>
              <p className="card-text">
                Upstream provider credentials are encrypted at rest with
                AES-256-GCM and injected transparently by the gateway at proxy
                time.
              </p>
            </article>

            <article className="feature-card">
              <div className="icon-box">
                <Activity size={20} />
              </div>
              <h3 className="card-title">Kafka Usage Telemetry</h3>
              <p className="card-text">
                Every proxied invocation emits non-blocking events to Apache
                Kafka for p50/p95/p99 latency aggregation and quota alerts.
              </p>
            </article>

            <article className="feature-card">
              <div className="icon-box cyan">
                <Server size={20} />
              </div>
              <h3 className="card-title">Database-per-Service</h3>
              <p className="card-text">
                Dedicated PostgreSQL schemas for auth, users, catalog,
                subscriptions, api keys, and notifications ensure zero tight
                coupling.
              </p>
            </article>

            <article className="feature-card">
              <div className="icon-box emerald">
                <ShieldCheck size={20} />
              </div>
              <h3 className="card-title">RBAC &amp; Token Rotation</h3>
              <p className="card-text">
                JWT access tokens paired with SHA-256 refresh token families and
                reuse detection protect consumer and provider accounts.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* ─── Providers vs Consumers ─── */}
      <section id="architecture" className="section">
        <div className="container">
          <div className="section-header">
            <div className="section-eyebrow">Two-Sided Ecosystem</div>
            <h2 className="section-title">
              Designed for API Providers &amp; Consumers
            </h2>
          </div>

          <div className="card-grid-2">
            <div className="feature-card">
              <h3 className="card-title">For API Providers</h3>
              <p className="card-text">
                Publish versioned APIs, define tiered pricing plans, and protect
                your upstream infrastructure behind our edge gateway.
              </p>
              <ul className="checklist">
                <li>
                  <CheckCircle2 size={16} />
                  <span>
                    Register APIs with semantic versions, OpenAPI docs, and
                    categories
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={16} />
                  <span>
                    Configure Free, Basic, and Pro rate limits &amp; monthly
                    quotas
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={16} />
                  <span>
                    Monitor endpoint latency, error rates, and subscriber growth
                  </span>
                </li>
              </ul>
            </div>

            <div className="feature-card">
              <h3 className="card-title">For API Consumers</h3>
              <p className="card-text">
                Discover vetted APIs in one marketplace, subscribe in seconds,
                and manage credentials across your applications.
              </p>
              <ul className="checklist">
                <li>
                  <CheckCircle2 size={16} />
                  <span>
                    Browse categorized APIs with live schemas and documentation
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={16} />
                  <span>
                    Self-service API key issuance, rotation, and instant
                    revocation
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={16} />
                  <span>
                    Real-time quota tracking with 80% and 100% usage alerts
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ─── Explore Categories ─── */}
      <section id="categories" className="section">
        <div className="container">
          <div className="categories-header-row">
            <div>
              <div className="section-eyebrow">Marketplace Catalog</div>
              <h2 className="section-title">Explore Categories</h2>
              <p className="section-desc">
                Browse API domains powered by{' '}
                <code>api-catalog-service</code>.
              </p>
            </div>

            <span
              className={`status-chip ${isLiveCatalog ? '' : 'fallback'}`}
            >
              {isLiveCatalog
                ? 'Live from Catalog Service'
                : 'Preview Catalog (Start backend for live data)'}
            </span>
          </div>

          <div className="card-grid-3">
            {categories.map((cat) => (
              <article key={cat.id || cat.slug} className="category-card">
                <div>
                  <span className="category-slug">/{cat.slug}</span>
                  <h3 className="card-title" style={{ marginTop: 6 }}>
                    {cat.name}
                  </h3>
                  <p className="card-text">
                    {cat.description ||
                      'Explore published endpoints, documentation, and subscription plans.'}
                  </p>
                </div>

                <Link
                  to={`/catalog?category=${encodeURIComponent(cat.slug)}`}
                  className="btn btn-secondary"
                >
                  <span>View in Catalog</span>
                  <ArrowRight size={15} />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
