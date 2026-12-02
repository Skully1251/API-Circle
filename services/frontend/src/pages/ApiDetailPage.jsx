import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Globe,
  KeyRound,
  Layers,
  Plus,
  Tag,
} from 'lucide-react';
import { catalogService } from '../services/catalogService';
import { subscriptionService } from '../services/subscriptionService';
import { apiKeyService } from '../services/apiKeyService';
import { useAuth } from '../context/AuthContext';
import { config } from '../config/env';

function formatJson(val) {
  if (!val) return null;
  if (typeof val === 'string') return val;
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val);
  }
}

function parseOptionalJson(text, label) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    throw new Error(`${label} must be valid JSON.`);
  }
}

export default function ApiDetailPage() {
  const { idOrSlug } = useParams();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();

  const [api, setApi] = useState(null);
  const [plans, setPlans] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const [expandedEndpointId, setExpandedEndpointId] = useState(null);
  const [showAddEndpoint, setShowAddEndpoint] = useState(false);

  // Add-endpoint form state (for API owner)
  const [newMethod, setNewMethod] = useState('POST');
  const [newPath, setNewPath] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newBodyType, setNewBodyType] = useState('application/json');
  const [newRequestExample, setNewRequestExample] = useState('{\n  "example": "value"\n}');
  const [newQueryParams, setNewQueryParams] = useState('');
  const [newResponseExample, setNewResponseExample] = useState('{\n  "status": "ok"\n}');
  const [isAddingEndpoint, setIsAddingEndpoint] = useState(false);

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
      if (apiData?.endpoints?.length > 0 && !expandedEndpointId) {
        setExpandedEndpointId(apiData.endpoints[0].id);
      }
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
  const defaultVersion =
    api?.versions?.find((v) => v.is_default)?.version ||
    api?.versions?.[0]?.version ||
    'v1';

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

  async function handleAddEndpoint(e) {
    e.preventDefault();
    setActionError('');
    if (!newPath.trim()) {
      setActionError('Endpoint path is required.');
      return;
    }

    let reqEx = null;
    let qParams = null;
    let respEx = null;
    try {
      reqEx =
        newBodyType !== 'none'
          ? parseOptionalJson(newRequestExample, 'Request Body Example')
          : null;
      qParams = parseOptionalJson(newQueryParams, 'Query Parameters');
      respEx = parseOptionalJson(newResponseExample, 'Response Example');
    } catch (parseErr) {
      setActionError(parseErr.message);
      return;
    }

    setIsAddingEndpoint(true);
    try {
      const targetVersionId =
        api?.versions?.find((v) => v.is_default)?.id || api?.versions?.[0]?.id;

      await catalogService.createEndpoint(api.id, {
        api_version_id: targetVersionId,
        method: newMethod,
        path: newPath.trim().startsWith('/') ? newPath.trim() : `/${newPath.trim()}`,
        summary: newSummary.trim() || undefined,
        description: newDescription.trim() || undefined,
        request_body_schema:
          newBodyType !== 'none'
            ? { contentType: newBodyType, example: reqEx }
            : undefined,
        query_parameters: qParams || undefined,
        response_schema: respEx
          ? { status: 200, contentType: 'application/json', example: respEx }
          : undefined,
      });

      setNewPath('');
      setNewSummary('');
      setNewDescription('');
      setShowAddEndpoint(false);
      await loadDetails();
    } catch (err) {
      setActionError(err.message || 'Failed to add endpoint.');
    } finally {
      setIsAddingEndpoint(false);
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
            <span>Back to Explore</span>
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
          <span>Back to Explore</span>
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

        {/* Unified Studio Surface: Versions + Interactive Endpoints */}
        <div className="studio-shell" style={{ marginBottom: 36 }}>
          <div className="studio-section">
            <div className="studio-section-head">
              <div>
                <h2 className="studio-section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Layers size={18} />
                  <span>Versions &amp; Gateway Routing ({api.versions?.length || 0})</span>
                </h2>
                <p className="studio-section-sub">
                  Call any endpoint below through <code>{config.gatewayPublicUrl}</code> using header <code>x-api-circle-key</code>.
                </p>
              </div>
            </div>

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
                        Gateway Base Path: /{api.slug}/{ver.version}/*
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

          <div className="studio-section">
            <div className="studio-section-head">
              <div>
                <h2 className="studio-section-title">
                  API Endpoints ({api.endpoints?.length || 0})
                </h2>
                <p className="studio-section-sub">
                  Click an endpoint to inspect its description, request body format, and example response.
                </p>
              </div>

              {isOwnApi && api.versions?.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowAddEndpoint((v) => !v)}
                >
                  <Plus size={15} />
                  <span>{showAddEndpoint ? 'Close' : 'Add Endpoint'}</span>
                </button>
              )}
            </div>

            {showAddEndpoint && isOwnApi && (
              <form
                onSubmit={handleAddEndpoint}
                className="endpoint-row-body"
                style={{
                  border: '1px solid var(--glass-border)',
                  borderRadius: 'var(--radius-md)',
                  marginBottom: 20,
                }}
              >
                <div className="card-grid-3">
                  <div className="form-group">
                    <label className="form-label">HTTP Method</label>
                    <select
                      className="form-input"
                      value={newMethod}
                      onChange={(e) => {
                        const m = e.target.value;
                        setNewMethod(m);
                        setNewBodyType(['POST', 'PUT', 'PATCH'].includes(m) ? 'application/json' : 'none');
                      }}
                    >
                      <option value="GET">GET</option>
                      <option value="POST">POST</option>
                      <option value="PUT">PUT</option>
                      <option value="PATCH">PATCH</option>
                      <option value="DELETE">DELETE</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Path *</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="/forecast"
                      value={newPath}
                      onChange={(e) => setNewPath(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Summary</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Get 7-day forecast"
                      value={newSummary}
                      onChange={(e) => setNewSummary(e.target.value)}
                    />
                  </div>
                </div>

                <div className="card-grid-2">
                  <div className="form-group">
                    <label className="form-label">What does this endpoint do?</label>
                    <textarea
                      rows={2}
                      className="form-input"
                      placeholder="Explain purpose, parameters, and expected output..."
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Request Body Type</label>
                    <select
                      className="form-input"
                      value={newBodyType}
                      onChange={(e) => setNewBodyType(e.target.value)}
                    >
                      <option value="none">None (No Request Body)</option>
                      <option value="application/json">application/json</option>
                      <option value="multipart/form-data">multipart/form-data</option>
                      <option value="application/x-www-form-urlencoded">application/x-www-form-urlencoded</option>
                    </select>
                  </div>
                </div>

                <div className="card-grid-2">
                  {newBodyType !== 'none' && (
                    <div className="form-group">
                      <label className="form-label">Request Body Example ({newBodyType})</label>
                      <textarea
                        rows={3}
                        className="form-input code-textarea"
                        value={newRequestExample}
                        onChange={(e) => setNewRequestExample(e.target.value)}
                      />
                    </div>
                  )}
                  <div className="form-group">
                    <label className="form-label">Query Parameters (JSON, optional)</label>
                    <textarea
                      rows={3}
                      className="form-input code-textarea"
                      placeholder='{"city": "London"}'
                      value={newQueryParams}
                      onChange={(e) => setNewQueryParams(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Response Example (JSON)</label>
                    <textarea
                      rows={3}
                      className="form-input code-textarea"
                      value={newResponseExample}
                      onChange={(e) => setNewResponseExample(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowAddEndpoint(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={isAddingEndpoint}
                  >
                    {isAddingEndpoint ? 'Saving...' : 'Save Endpoint'}
                  </button>
                </div>
              </form>
            )}

            {api.endpoints?.length > 0 ? (
              <div className="endpoint-accordion">
                {api.endpoints.map((ep) => {
                  const isOpen = expandedEndpointId === ep.id;
                  const reqContentType = ep.request_body_schema?.contentType;
                  const reqExample = ep.request_body_schema?.example ?? ep.request_body_schema;
                  const respExample = ep.response_schema?.example ?? ep.response_schema;
                  const curlSample = `curl -X ${ep.method} "${config.gatewayPublicUrl}/${api.slug}/${defaultVersion}${ep.path}" \\\n  -H "x-api-circle-key: YOUR_API_KEY"${
                    reqContentType && reqContentType !== 'none'
                      ? ` \\\n  -H "Content-Type: ${reqContentType}" \\\n  -d '${JSON.stringify(reqExample || {})}'`
                      : ''
                  }`;

                  return (
                    <div key={ep.id} className="endpoint-row">
                      <button
                        type="button"
                        className="endpoint-row-header"
                        onClick={() => setExpandedEndpointId(isOpen ? null : ep.id)}
                      >
                        <div className="endpoint-row-left">
                          <span className={`method-badge method-${ep.method}`}>
                            {ep.method}
                          </span>
                          <span className="endpoint-path">{ep.path}</span>
                          {ep.summary && (
                            <span className="endpoint-summary-inline">
                              &mdash; {ep.summary}
                            </span>
                          )}
                        </div>
                        {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>

                      {isOpen && (
                        <div className="endpoint-row-body">
                          <div>
                            <div className="form-label" style={{ marginBottom: 4 }}>
                              Description
                            </div>
                            <p className="card-text">
                              {ep.description || ep.summary || 'No detailed description provided for this endpoint.'}
                            </p>
                          </div>

                          <div className="spec-meta-row">
                            <span>Request Body Type:</span>
                            <span className="badge badge-neutral">
                              {reqContentType || (['POST', 'PUT', 'PATCH'].includes(ep.method) ? 'application/json' : 'None')}
                            </span>
                          </div>

                          <div className="card-grid-2">
                            {reqExample && (
                              <div>
                                <div className="form-label" style={{ marginBottom: 6 }}>
                                  Request Body Example
                                </div>
                                <pre className="code-block-clean">
                                  <code>{formatJson(reqExample)}</code>
                                </pre>
                              </div>
                            )}

                            {ep.query_parameters && (
                              <div>
                                <div className="form-label" style={{ marginBottom: 6 }}>
                                  Query Parameters
                                </div>
                                <pre className="code-block-clean">
                                  <code>{formatJson(ep.query_parameters)}</code>
                                </pre>
                              </div>
                            )}

                            {respExample && (
                              <div>
                                <div className="form-label" style={{ marginBottom: 6 }}>
                                  Response Example (200 OK)
                                </div>
                                <pre className="code-block-clean">
                                  <code>{formatJson(respExample)}</code>
                                </pre>
                              </div>
                            )}
                          </div>

                          <div>
                            <div className="form-label" style={{ marginBottom: 6 }}>
                              Example Request
                            </div>
                            <pre className="code-block-clean">
                              <code>{curlSample}</code>
                            </pre>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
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
