import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Globe,
  KeyRound,
  Layers,
  Tag,
} from 'lucide-react';
import { catalogService } from '../services/catalogService';
import { subscriptionService } from '../services/subscriptionService';
import { apiKeyService } from '../services/apiKeyService';
import { useAuth } from '../context/AuthContext';

export default function ApiDetailPage() {
  const { idOrSlug } = useParams();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();

  const [api, setApi] = useState(null);
  const [plans, setPlans] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const [subscribingPlanId, setSubscribingPlanId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [createdSubscription, setCreatedSubscription] = useState(null);
  const [issuedKey, setIssuedKey] = useState(null);
  const [isIssuingKey, setIsIssuingKey] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadDetails = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const apiData = await catalogService.getApiDetails(idOrSlug);
      setApi(apiData);
      if (apiData?.id) {
        const planData = await subscriptionService
          .listApiPlans(apiData.id)
          .catch(() => ({ plans: [] }));
        const loadedPlans = planData?.plans || planData?.items || [];
        setPlans(Array.isArray(loadedPlans) ? loadedPlans : []);
      }
    } catch (err) {
      setError(err.message || 'Unable to load API details.');
    } finally {
      setIsLoading(false);
    }
  }, [idOrSlug]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  const isOwnApi = Boolean(user?.id && api?.provider_id === user.id);

  async function handleSubscribe(planId) {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    if (isOwnApi) {
      setActionError('Providers cannot subscribe to their own API.');
      return;
    }

    setActionError('');
    setSubscribingPlanId(planId);
    try {
      const result = await subscriptionService.subscribe({
        consumerId: user.id,
        planId,
        apiId: api.id,
      });
      setCreatedSubscription(result?.subscription || result);
    } catch (err) {
      setActionError(err.message || 'Subscription failed.');
    } finally {
      setSubscribingPlanId(null);
    }
  }

  async function handleIssueKey() {
    if (!createdSubscription?.id) return;
    setActionError('');
    setIsIssuingKey(true);
    try {
      const result = await apiKeyService.issueKey({
        subscriptionId: createdSubscription.id,
        apiId: api.id,
        name: `${api.slug}-key`,
      });
      setIssuedKey(result);
    } catch (err) {
      setActionError(err.message || 'Failed to issue API key.');
    } finally {
      setIsIssuingKey(false);
    }
  }

  function handleCopyKey() {
    if (!issuedKey?.apiKey) return;
    navigator.clipboard.writeText(issuedKey.apiKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (isLoading) {
    return (
      <section className="section">
        <div className="container">
          <p className="section-desc">Loading API details...</p>
        </div>
      </section>
    );
  }

  if (error || !api) {
    return (
      <section className="section">
        <div className="container">
          <Link to="/catalog" className="btn btn-ghost" style={{ marginBottom: 20 }}>
            <ArrowLeft size={16} />
            <span>Back to Catalog</span>
          </Link>
          <div className="alert alert-error">
            <AlertCircle size={18} />
            <span>{error || 'API not found.'}</span>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section" style={{ paddingTop: 40 }}>
      <div className="container">
        <Link to="/catalog" className="btn btn-ghost" style={{ marginBottom: 20 }}>
          <ArrowLeft size={16} />
          <span>Back to Catalog</span>
        </Link>

        {/* Header */}
        <div className="detail-header">
          <div>
            <div className="api-card-top" style={{ justifyContent: 'flex-start', gap: 12 }}>
              <span className="category-slug">/{api.slug}</span>
              <span className={`badge badge-${api.status}`}>{api.status}</span>
              <span className="badge badge-neutral">{api.visibility}</span>
            </div>
            <h1 className="section-title" style={{ marginTop: 8 }}>
              {api.name}
            </h1>
            <p className="section-desc">
              {api.description || api.short_description || 'No description provided.'}
            </p>
            {Array.isArray(api.tags) && api.tags.length > 0 && (
              <div className="tag-list" style={{ marginTop: 14 }}>
                {api.tags.map((tag) => (
                  <span key={tag} className="tag-chip">
                    <Tag size={11} />
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {api.website_url && (
            <a
              href={api.website_url}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary"
            >
              <Globe size={16} />
              <span>Provider Website</span>
            </a>
          )}
        </div>

        {actionError && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 24 }}>
            <AlertCircle size={18} />
            <span>{actionError}</span>
          </div>
        )}

        {createdSubscription && (
          <div className="alert alert-success" style={{ marginBottom: 24, flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <CheckCircle2 size={18} />
              <strong>Subscribed!</strong>
              <span>Subscription ID: <code>{createdSubscription.id}</code></span>
            </div>
            {!issuedKey ? (
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleIssueKey}
                  disabled={isIssuingKey}
                >
                  <KeyRound size={16} />
                  <span>{isIssuingKey ? 'Generating...' : 'Generate API Key'}</span>
                </button>
                <Link to="/dashboard" className="btn btn-secondary">
                  Open Dashboard
                </Link>
              </div>
            ) : (
              <div style={{ width: '100%' }}>
                <p style={{ marginBottom: 6 }}>
                  Save this key now — plaintext keys are shown <strong>only once</strong>:
                </p>
                <div className="token-box" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <span>{issuedKey.apiKey}</span>
                  <button type="button" className="btn btn-secondary" onClick={handleCopyKey}>
                    <Copy size={14} />
                    <span>{copied ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Versions & Endpoints */}
        <div className="card-grid-2" style={{ marginBottom: 36 }}>
          <div className="feature-card">
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Layers size={18} />
              <span>Versions ({api.versions?.length || 0})</span>
            </h2>
            {api.versions?.length > 0 ? (
              <div className="detail-list">
                {api.versions.map((ver) => (
                  <div key={ver.id} className="detail-list-item">
                    <div>
                      <strong>{ver.version}</strong>
                      {ver.is_default && (
                        <span className="badge badge-published" style={{ marginLeft: 8 }}>
                          default
                        </span>
                      )}
                      <div className="category-slug" style={{ marginTop: 4 }}>
                        Gateway route: /{api.slug}/{ver.version}/*
                      </div>
                    </div>
                    <span className="badge badge-neutral">{ver.status}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="card-text">No versions published yet.</p>
            )}
          </div>

          <div className="feature-card">
            <h2 className="card-title">Endpoints ({api.endpoints?.length || 0})</h2>
            {api.endpoints?.length > 0 ? (
              <div className="detail-list">
                {api.endpoints.map((ep) => (
                  <div key={ep.id} className="detail-list-item">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className={`method-badge method-${ep.method}`}>
                        {ep.method}
                      </span>
                      <code>{ep.path}</code>
                    </div>
                    {ep.summary && (
                      <span className="card-text" style={{ fontSize: '0.82rem' }}>
                        {ep.summary}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="card-text">No endpoints documented yet.</p>
            )}
          </div>
        </div>

        {/* Subscription Plans */}
        <div>
          <h2 className="section-title" style={{ fontSize: '1.5rem', marginBottom: 16 }}>
            Subscription Plans
          </h2>
          {plans.length === 0 ? (
            <div className="feature-card">
              <p className="card-text">
                No pricing plans have been configured for this API yet.
              </p>
            </div>
          ) : (
            <div className="card-grid-3">
              {plans.map((plan) => (
                <article key={plan.id} className="category-card">
                  <div>
                    <div className="api-card-top">
                      <span className="category-slug">{plan.slug}</span>
                      <span className="metric-value" style={{ fontSize: '1.2rem' }}>
                        ${Number(plan.price_monthly || 0).toFixed(0)}/mo
                      </span>
                    </div>
                    <h3 className="card-title" style={{ marginTop: 8 }}>
                      {plan.name}
                    </h3>
                    <p className="card-text">
                      {plan.rate_limit_per_second} req/sec &bull;{' '}
                      {Number(plan.request_limit_monthly || 0).toLocaleString()} req/month
                    </p>
                  </div>

                  {isOwnApi ? (
                    <span className="badge badge-neutral" style={{ justifyContent: 'center', padding: '10px 14px' }}>
                      Your API (Self-subscribe disabled)
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={subscribingPlanId === plan.id}
                      onClick={() => handleSubscribe(plan.id)}
                    >
                      {subscribingPlanId === plan.id
                        ? 'Subscribing...'
                        : isAuthenticated
                          ? 'Subscribe to Plan'
                          : 'Sign in to Subscribe'}
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
