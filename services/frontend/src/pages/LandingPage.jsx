import { useState } from 'react';
import { Link } from 'react-router-dom';
import { config } from '../config/env';
import {
  Activity,
  ArrowRight,
  Building2,
  CheckCircle2,
  Code2,
  Compass,
  Cpu,
  KeyRound,
  Lock,
  Mail,
  Send,
} from 'lucide-react';

export default function LandingPage() {
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSent, setContactSent] = useState(false);

  function handleContactSubmit(e) {
    e.preventDefault();
    if (!contactName.trim() || !contactEmail.trim() || !contactMessage.trim()) {
      return;
    }
    setContactSent(true);
    setContactName('');
    setContactEmail('');
    setContactMessage('');
  }

  return (
    <>
      {/* ─── Hero Section (Normal left + Slant-curvy right graphic) ─── */}
      <section className="hero-split">
        <div className="hero-split-grid">
          <div className="hero-left">
            <div className="hero-left-inner">

              <h1 className="hero-title">
                One Circle for Every Developer API
              </h1>

              <p className="hero-subtitle">
                Discover, subscribe to, and govern production APIs through a
                single sub-5ms gateway with dual-token keys, Rate
                limiting, and real-time telemetry.
              </p>

              <div className="hero-cta">
                <Link to="/catalog" className="btn btn-primary btn-lg">
                  <Compass size={18} />
                  <span>Explore</span>
                  <ArrowRight size={17} />
                </Link>
              </div>
            </div>
          </div>

          <div className="hero-right">
            {/* Slant curvy separation */}
            <svg
              className="hero-curve-divider"
              viewBox="0 0 130 540"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M0,0 L110,0 C55,150 95,350 20,540 L0,540 Z"
                fill="#0b0f17"
              />
            </svg>

            {/* Tilted Code Screen Background */}
            <div className="hero-code-screen" aria-label="API Circle gateway code preview">
              <div className="code-screen-topbar">
                <div className="code-screen-dots">
                  <span className="code-dot" style={{ backgroundColor: '#ef4444' }} />
                  <span className="code-dot" style={{ backgroundColor: '#f59e0b' }} />
                  <span className="code-dot" style={{ backgroundColor: '#10b981' }} />
                </div>
                <span className="code-screen-tab">gateway-client.js</span>
                <span>port :3000</span>
              </div>

              <div className="code-screen-body">
                <div className="code-line-numbers" aria-hidden="true">
                  {Array.from({ length: 18 }, (_, i) => (
                    <span key={i + 1}>{i + 1}</span>
                  ))}
                </div>
                <pre className="code-pre">
                  <code>
                    <span className="tok-comment">// Invoke any subscribed API via API Circle Gateway</span>
                    {'\n'}
                    <span className="tok-kw">const</span> res = <span className="tok-kw">await</span>{' '}
                    <span className="tok-fn">fetch</span>(
                    <span className="tok-str">&apos;{config.gatewayPublicUrl}/sim-finance/v1/convert&apos;</span>, {'{'}
                    {'\n'}
                    {'  '}<span className="tok-key">method</span>:{' '}
                    <span className="tok-str">&apos;POST&apos;</span>,
                    {'\n'}
                    {'  '}<span className="tok-key">headers</span>: {'{'}
                    {'\n'}
                    {'    '}<span className="tok-str">&apos;Content-Type&apos;</span>:{' '}
                    <span className="tok-str">&apos;application/json&apos;</span>,
                    {'\n'}
                    {'    '}<span className="tok-str">&apos;x-api-circle-key&apos;</span>:{' '}
                    <span className="tok-str">&apos;ac_live_7b9a1c2d_3f8e9a...&apos;</span>,
                    {'\n'}
                    {'  '}{'}'},
                    {'\n'}
                    {'  '}<span className="tok-key">body</span>: JSON.<span className="tok-fn">stringify</span>({'{ '}
                    <span className="tok-key">from</span>: <span className="tok-str">&apos;USD&apos;</span>,{' '}
                    <span className="tok-key">to</span>: <span className="tok-str">&apos;EUR&apos;</span>,{' '}
                    <span className="tok-key">amount</span>: <span className="tok-num">100</span>
                    {' }'}),
                    {'\n'}
                    {'}'});
                    {'\n\n'}
                    <span className="tok-comment">// 200 OK • Redis Token Bucket • AES-256-GCM Secret Injected</span>
                    {'\n'}
                    <span className="tok-kw">const</span> data = <span className="tok-kw">await</span> res.<span className="tok-fn">json</span>();
                    {'\n'}
                    <span className="tok-comment">// {'{'}</span>
                    {'\n'}
                    <span className="tok-comment">//   &quot;provider&quot;: &quot;mock-finance-api&quot;,</span>
                    {'\n'}
                    <span className="tok-comment">//   &quot;from&quot;: &quot;USD&quot;, &quot;to&quot;: &quot;EUR&quot;,</span>
                    {'\n'}
                    <span className="tok-comment">//   &quot;rate&quot;: 0.92, &quot;convertedAmount&quot;: 92</span>
                    {'\n'}
                    <span className="tok-comment">// {'}'}</span>
                  </code>
                </pre>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── About Section ─── */}
      <section id="about" className="section landing-section">
        <div className="container">
          <div className="section-header">
            <div className="section-eyebrow">About Us</div>
            <h2 className="section-title">
              Built for Clean, Reliable API Operations
            </h2>
            <p className="section-desc">
              API Circle separates high-speed runtime proxying from control
              plane lifecycle management across isolated microservices.
            </p>
          </div>

          <div className="card-grid-3">
            <article className="feature-card">
              <div className="icon-box">
                <KeyRound size={20} />
              </div>
              <h3 className="card-title">Dual-Token Credentials</h3>
              <p className="card-text">
                Plaintext keys are shown once on issuance. Only the prefix and
                SHA-256 hash are stored, with instant Redis invalidation.
              </p>
            </article>

            <article className="feature-card">
              <div className="icon-box">
                <Cpu size={20} />
              </div>
              <h3 className="card-title">Atomic Redis Rate Limiting</h3>
              <p className="card-text">
                Distributed Token Bucket evaluation and monthly quota checks run
                atomically in Redis Lua with zero database locks.
              </p>
            </article>

            <article className="feature-card">
              <div className="icon-box">
                <Lock size={20} />
              </div>
              <h3 className="card-title">Encrypted Provider Secrets</h3>
              <p className="card-text">
                Upstream provider credentials are encrypted at rest with
                AES-256-GCM and injected transparently by the gateway.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* ─── How to Use Section ─── */}
      <section id="how-to-use" className="section landing-section">
        <div className="container">
          <div className="section-header">
            <div className="section-eyebrow">How to Use</div>
            <h2 className="section-title">From Discovery to First Request</h2>
            <p className="section-desc">
              Three simple steps for both API Providers and Consumers.
            </p>
          </div>

          <div className="card-grid-3">
            <article className="feature-card">
              <span className="step-number">STEP 01</span>
              <h3 className="card-title">Publish or Explore</h3>
              <p className="card-text">
                Providers register versioned APIs and pricing plans via{' '}
                <strong>Create API</strong>. Consumers browse all published
                services on <strong>Explore</strong>.
              </p>
            </article>

            <article className="feature-card">
              <span className="step-number">STEP 02</span>
              <h3 className="card-title">Subscribe &amp; Issue Key</h3>
              <p className="card-text">
                Select a Free or Pro tier plan on any API page or in your
                Dashboard, then generate an <code>ac_live_...</code> key.
              </p>
            </article>

            <article className="feature-card">
              <span className="step-number">STEP 03</span>
              <h3 className="card-title">Invoke via Gateway</h3>
              <p className="card-text">
                Send requests to <code>/:slug/:version/*</code> with the{' '}
                <code>x-api-circle-key</code> header and track live quotas.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* ─── Used By Who Section ─── */}
      <section id="used-by" className="section landing-section">
        <div className="container">
          <div className="section-header">
            <div className="section-eyebrow">Used By Who</div>
            <h2 className="section-title">
              Trusted Across Modern Engineering Teams
            </h2>
            <p className="section-desc">
              Designed for teams publishing external developer products and
              consumers integrating multiple third-party services.
            </p>
          </div>

          <div className="card-grid-4">
            <article className="feature-card">
              <div className="icon-box">
                <Code2 size={20} />
              </div>
              <h3 className="card-title">API Providers</h3>
              <p className="card-text">
                Monetize microservices with tiered quotas, versioning, and docs.
              </p>
            </article>

            <article className="feature-card">
              <div className="icon-box">
                <Activity size={20} />
              </div>
              <h3 className="card-title">FinTech Teams</h3>
              <p className="card-text">
                Consume FX, market feeds, and payment APIs behind strict SLAs.
              </p>
            </article>

            <article className="feature-card">
              <div className="icon-box">
                <Cpu size={20} />
              </div>
              <h3 className="card-title">AI &amp; Data Builders</h3>
              <p className="card-text">
                Centralize inference, embeddings, and weather/geo data pipelines.
              </p>
            </article>

            <article className="feature-card">
              <div className="icon-box">
                <Building2 size={20} />
              </div>
              <h3 className="card-title">Platform Orgs</h3>
              <p className="card-text">
                Standardize internal and partner API governance in one gateway.
              </p>
            </article>
          </div>

          <div className="logo-strip" aria-label="Ecosystem teams">
            <span className="logo-pill">Nimbus Cloud Labs</span>
            <span className="logo-pill">QuantAI Systems</span>
            <span className="logo-pill">CoreUtils Studio</span>
            <span className="logo-pill">Acme FinBot</span>
            <span className="logo-pill">GeoPulse Inc.</span>
          </div>
        </div>
      </section>

      {/* ─── Contact Us Section ─── */}
      <section id="contact" className="section landing-section">
        <div className="container">
          <div className="card-grid-2" style={{ alignItems: 'start' }}>
            <div>
              <div className="section-eyebrow">Contact Us</div>
              <h2 className="section-title">Get in Touch</h2>
              <p className="section-desc" style={{ marginBottom: 24 }}>
                Have questions about publishing your API, enterprise rate
                limits, or platform integrations? Reach out to our team.
              </p>

              <div className="feature-card" style={{ display: 'inline-flex', alignItems: 'center', gap: 14 }}>
                <div className="icon-box" style={{ marginBottom: 0 }}>
                  <Mail size={18} />
                </div>
                <div>
                  <div className="card-title" style={{ marginBottom: 2 }}>
                    Developer Support
                  </div>
                  <div className="card-text">support@apicircle.dev</div>
                </div>
              </div>
            </div>

            <div className="feature-card">
              {contactSent ? (
                <div className="alert alert-success" role="status">
                  <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>Message received!</strong>
                    <p style={{ marginTop: 4 }}>
                      Thanks for reaching out. Our developer relations team will
                      reply shortly.
                    </p>
                  </div>
                </div>
              ) : (
                <form className="form-stack" onSubmit={handleContactSubmit}>
                  <div className="form-group">
                    <label htmlFor="contact-name" className="form-label">
                      Name
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      className="form-input"
                      placeholder="Your name"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="contact-email" className="form-label">
                      Email
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      className="form-input"
                      placeholder="you@company.com"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="contact-message" className="form-label">
                      Message
                    </label>
                    <textarea
                      id="contact-message"
                      rows={3}
                      className="form-input"
                      placeholder="Tell us how we can help..."
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      required
                    />
                  </div>

                  <button type="submit" className="btn btn-primary btn-full">
                    <Send size={16} />
                    <span>Send Message</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
