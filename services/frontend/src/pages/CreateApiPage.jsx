import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Plus,
  Rocket,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { catalogService } from '../services/catalogService';
import { subscriptionService } from '../services/subscriptionService';
import { useAuth } from '../context/AuthContext';

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function createEmptyEndpoint(index = 1) {
  return {
    localId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    method: 'GET',
    path: index === 1 ? '/items' : '',
    summary: '',
    description: '',
    bodyType: 'none',
    requestExample: '{\n  "example": "value"\n}',
    queryParams: '',
    responseExample: '{\n  "status": "ok"\n}',
    expanded: true,
  };
}

function safeParseJson(text, fieldLabel) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    throw new Error(`${fieldLabel} must be valid JSON.`);
  }
}

export default function CreateApiPage() {
  const navigate = useNavigate();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const [categories, setCategories] = useState([]);

  // 1. API Details
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [status, setStatus] = useState('published');
  const [tagsInput, setTagsInput] = useState('');

  // 2. Version & Upstream
  const [version, setVersion] = useState('v1');
  const [baseUrl, setBaseUrl] = useState('');

  // 3. Multiple Endpoints
  const [endpoints, setEndpoints] = useState([createEmptyEndpoint(1)]);

  // 4. Default Plan
  const [createDefaultPlan, setCreateDefaultPlan] = useState(true);
  const [planName, setPlanName] = useState('Free');
  const [planSlug, setPlanSlug] = useState('free');
  const [rateLimit, setRateLimit] = useState('10');
  const [monthlyLimit, setMonthlyLimit] = useState('10000');
  const [priceMonthly, setPriceMonthly] = useState('0');

  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    catalogService
      .listCategories({ flat: true })
      .then((data) => {
        if (Array.isArray(data?.items)) {
          setCategories(data.items);
        }
      })
      .catch(() => {});
  }, []);

  if (authLoading) {
    return (
      <section className="section">
        <div className="container">
          <p className="section-desc">Loading...</p>
        </div>
      </section>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const canPublish =
    user?.roles?.includes('provider') || user?.roles?.includes('admin');

  function handleNameChange(val) {
    setName(val);
    if (!slugTouched) {
      setSlug(slugify(val));
    }
  }

  function updateEndpoint(localId, patch) {
    setEndpoints((prev) =>
      prev.map((ep) => {
        if (ep.localId !== localId) return ep;
        const next = { ...ep, ...patch };
        if (patch.method) {
          const needsBody = ['POST', 'PUT', 'PATCH'].includes(patch.method);
          if (needsBody && ep.bodyType === 'none') {
            next.bodyType = 'application/json';
          } else if (!needsBody && ep.bodyType !== 'none') {
            next.bodyType = 'none';
          }
        }
        return next;
      })
    );
  }

  function addEndpoint() {
    setEndpoints((prev) => [
      ...prev.map((ep) => ({ ...ep, expanded: false })),
      createEmptyEndpoint(prev.length + 1),
    ]);
  }

  function removeEndpoint(localId) {
    setEndpoints((prev) => prev.filter((ep) => ep.localId !== localId));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setProgress('');

    if (!name.trim() || !slug.trim()) {
      setError('API Name and Slug are required.');
      return;
    }

    const activeEndpoints = endpoints.filter((ep) => ep.path.trim());
    if (activeEndpoints.length > 0 && !baseUrl.trim()) {
      setError('Upstream Base URL is required when registering endpoints.');
      return;
    }

    let parsedEndpoints = [];
    try {
      parsedEndpoints = activeEndpoints.map((ep, idx) => {
        const label = `Endpoint #${idx + 1} (${ep.method} ${ep.path})`;
        const reqExample =
          ep.bodyType !== 'none'
            ? safeParseJson(ep.requestExample, `${label} Request Body`)
            : null;
        const queryParams = safeParseJson(
          ep.queryParams,
          `${label} Query Parameters`
        );
        const respExample = safeParseJson(
          ep.responseExample,
          `${label} Response Example`
        );

        return {
          method: ep.method,
          path: ep.path.trim().startsWith('/')
            ? ep.path.trim()
            : `/${ep.path.trim()}`,
          summary: ep.summary.trim() || undefined,
          description: ep.description.trim() || undefined,
          request_body_schema:
            ep.bodyType !== 'none'
              ? {
                  contentType: ep.bodyType,
                  example: reqExample,
                }
              : undefined,
          query_parameters: queryParams || undefined,
          response_schema: respExample
            ? {
                status: 200,
                contentType: 'application/json',
                example: respExample,
              }
            : undefined,
        };
      });
    } catch (parseErr) {
      setError(parseErr.message);
      return;
    }

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setIsSubmitting(true);
    try {
      setProgress('Registering API in catalog...');
      const createdApi = await catalogService.createApi({
        name: name.trim(),
        slug: slug.trim(),
        category_id: categoryId || undefined,
        short_description: shortDescription.trim() || undefined,
        description: description.trim() || undefined,
        visibility,
        status,
        tags,
      });

      let createdVersion = null;
      if (baseUrl.trim()) {
        setProgress('Publishing initial version...');
        createdVersion = await catalogService.createVersion(createdApi.id, {
          version: version.trim() || 'v1',
          base_url: baseUrl.trim(),
          is_default: true,
          status: status === 'published' ? 'active' : 'draft',
        });
      }

      if (parsedEndpoints.length > 0 && createdVersion?.id) {
        for (let i = 0; i < parsedEndpoints.length; i += 1) {
          setProgress(
            `Registering endpoint ${i + 1} of ${parsedEndpoints.length}...`
          );
          await catalogService.createEndpoint(createdApi.id, {
            api_version_id: createdVersion.id,
            ...parsedEndpoints[i],
          });
        }
      }

      if (createDefaultPlan && planName.trim()) {
        setProgress('Creating subscription plan...');
        await subscriptionService.createApiPlan(createdApi.id, {
          name: planName.trim(),
          slug: planSlug.trim() || slugify(planName),
          priceMonthly: Number(priceMonthly) || 0,
          rateLimitPerSecond: Number(rateLimit) || 10,
          requestLimitMonthly: Number(monthlyLimit) || 10000,
        });
      }

      navigate(`/apis/${createdApi.slug}`);
    } catch (err) {
      setError(err.message || 'Failed to create API service.');
      setProgress('');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="section" style={{ paddingTop: 40 }}>
      <div className="container" style={{ maxWidth: 900 }}>
        <Link to="/catalog" className="btn btn-ghost" style={{ marginBottom: 16 }}>
          <ArrowLeft size={16} />
          <span>Back to Explore</span>
        </Link>

        <div className="section-header" style={{ marginBottom: 28 }}>
          <div className="section-eyebrow">Provider Studio</div>
          <h1 className="section-title">Publish an API Service</h1>
          <p className="section-desc">
            Configure metadata, upstream version, multiple documented endpoints
            with request/response examples, and a subscription plan.
          </p>
        </div>

        {!canPublish ? (
          <div className="studio-shell">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <ShieldAlert size={24} color="#f59e0b" />
              <h2 className="card-title" style={{ margin: 0 }}>
                Provider Role Required
              </h2>
            </div>
            <p className="card-text" style={{ marginBottom: 18 }}>
              You are currently signed in as <strong>{user.email}</strong> with
              role <strong>{user.roles?.join(', ') || 'consumer'}</strong>.
              Publishing APIs requires a <strong>Provider</strong> account.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Link to="/signup" className="btn btn-primary">
                <Plus size={16} />
                <span>Create Provider Account</span>
              </Link>
              <Link to="/catalog" className="btn btn-secondary">
                Explore APIs
              </Link>
            </div>
          </div>
        ) : (
          <form className="studio-shell" onSubmit={handleSubmit}>
            {error && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: 24 }}>
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{error}</span>
              </div>
            )}

            {/* Section 1: API Details */}
            <div className="studio-section">
              <div className="studio-section-head">
                <div>
                  <h2 className="studio-section-title">API Identity &amp; Overview</h2>
                  <p className="studio-section-sub">
                    How your service appears in the API Circle marketplace.
                  </p>
                </div>
              </div>

              <div className="form-stack">
                <div className="card-grid-2">
                  <div className="form-group">
                    <label htmlFor="api-name" className="form-label">
                      API Name *
                    </label>
                    <input
                      id="api-name"
                      type="text"
                      className="form-input"
                      placeholder="Weather Forecast API"
                      value={name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="api-slug" className="form-label">
                      URL Slug *
                    </label>
                    <input
                      id="api-slug"
                      type="text"
                      className="form-input"
                      placeholder="weather-forecast"
                      value={slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setSlug(slugify(e.target.value));
                      }}
                      required
                    />
                  </div>
                </div>

                <div className="card-grid-3">
                  <div className="form-group">
                    <label htmlFor="api-category" className="form-label">
                      Category
                    </label>
                    <select
                      id="api-category"
                      className="form-input"
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                    >
                      <option value="">Uncategorized</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label htmlFor="api-visibility" className="form-label">
                      Visibility
                    </label>
                    <select
                      id="api-visibility"
                      className="form-input"
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value)}
                    >
                      <option value="public">Public (Marketplace)</option>
                      <option value="private">Private</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label htmlFor="api-status" className="form-label">
                      Status
                    </label>
                    <select
                      id="api-status"
                      className="form-input"
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      <option value="published">Published</option>
                      <option value="draft">Draft</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="api-short-desc" className="form-label">
                    Short Summary
                  </label>
                  <input
                    id="api-short-desc"
                    type="text"
                    className="form-input"
                    placeholder="Real-time hyperlocal weather forecasts and alerts"
                    value={shortDescription}
                    onChange={(e) => setShortDescription(e.target.value)}
                  />
                </div>

                <div className="card-grid-2">
                  <div className="form-group">
                    <label htmlFor="api-desc" className="form-label">
                      Full Description
                    </label>
                    <textarea
                      id="api-desc"
                      rows={3}
                      className="form-input"
                      placeholder="Describe capabilities, SLA, and authentication..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="api-tags" className="form-label">
                      Tags (comma-separated)
                    </label>
                    <input
                      id="api-tags"
                      type="text"
                      className="form-input"
                      placeholder="weather, geo, rest"
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Upstream Version */}
            <div className="studio-section">
              <div className="studio-section-head">
                <div>
                  <h2 className="studio-section-title">Upstream Version &amp; Routing</h2>
                  <p className="studio-section-sub">
                    Target backend URL proxied by API Gateway at{' '}
                    <code>/{slug || 'slug'}/{version || 'v1'}/*</code>.
                  </p>
                </div>
              </div>

              <div className="card-grid-2">
                <div className="form-group">
                  <label htmlFor="api-version" className="form-label">
                    Version
                  </label>
                  <input
                    id="api-version"
                    type="text"
                    className="form-input"
                    placeholder="v1"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="api-base-url" className="form-label">
                    Upstream Base URL
                  </label>
                  <input
                    id="api-base-url"
                    type="url"
                    className="form-input"
                    placeholder="https://api.yourdomain.com"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Multiple Endpoints */}
            <div className="studio-section">
              <div className="studio-section-head">
                <div>
                  <h2 className="studio-section-title">
                    Endpoints &amp; Examples ({endpoints.length})
                  </h2>
                  <p className="studio-section-sub">
                    Document every route, what it does, request body format, and
                    an example response.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={addEndpoint}
                >
                  <Plus size={15} />
                  <span>Add Endpoint</span>
                </button>
              </div>

              <div className="endpoint-accordion">
                {endpoints.map((ep, idx) => (
                  <div key={ep.localId} className="endpoint-row">
                    <div className="endpoint-row-header" style={{ cursor: 'default' }}>
                      <button
                        type="button"
                        onClick={() =>
                          updateEndpoint(ep.localId, { expanded: !ep.expanded })
                        }
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          background: 'transparent',
                          border: 'none',
                          color: 'inherit',
                          cursor: 'pointer',
                          flex: 1,
                          textAlign: 'left',
                        }}
                      >
                        <span className={`method-badge method-${ep.method}`}>
                          {ep.method}
                        </span>
                        <span className="endpoint-path">
                          {ep.path || `/endpoint-${idx + 1}`}
                        </span>
                        {ep.summary && (
                          <span className="endpoint-summary-inline">
                            &mdash; {ep.summary}
                          </span>
                        )}
                      </button>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {endpoints.length > 1 && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => removeEndpoint(ep.localId)}
                            title="Remove endpoint"
                            aria-label="Remove endpoint"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() =>
                            updateEndpoint(ep.localId, { expanded: !ep.expanded })
                          }
                          aria-label={ep.expanded ? 'Collapse endpoint' : 'Expand endpoint'}
                        >
                          {ep.expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </button>
                      </div>
                    </div>

                    {ep.expanded && (
                      <div className="endpoint-row-body">
                        <div className="card-grid-3">
                          <div className="form-group">
                            <label className="form-label">HTTP Method</label>
                            <select
                              className="form-input"
                              value={ep.method}
                              onChange={(e) =>
                                updateEndpoint(ep.localId, { method: e.target.value })
                              }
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
                              placeholder="/convert"
                              value={ep.path}
                              onChange={(e) =>
                                updateEndpoint(ep.localId, { path: e.target.value })
                              }
                            />
                          </div>

                          <div className="form-group">
                            <label className="form-label">Short Summary</label>
                            <input
                              type="text"
                              className="form-input"
                              placeholder="Convert currency amount"
                              value={ep.summary}
                              onChange={(e) =>
                                updateEndpoint(ep.localId, { summary: e.target.value })
                              }
                            />
                          </div>
                        </div>

                        <div className="card-grid-2">
                          <div className="form-group">
                            <label className="form-label">
                              What does this endpoint do?
                            </label>
                            <textarea
                              rows={2}
                              className="form-input"
                              placeholder="Explain parameters, behavior, and edge cases..."
                              value={ep.description}
                              onChange={(e) =>
                                updateEndpoint(ep.localId, { description: e.target.value })
                              }
                            />
                          </div>

                          <div className="form-group">
                            <label className="form-label">Request Body Type</label>
                            <select
                              className="form-input"
                              value={ep.bodyType}
                              onChange={(e) =>
                                updateEndpoint(ep.localId, { bodyType: e.target.value })
                              }
                            >
                              <option value="none">None (No Request Body)</option>
                              <option value="application/json">application/json</option>
                              <option value="multipart/form-data">multipart/form-data</option>
                              <option value="application/x-www-form-urlencoded">
                                application/x-www-form-urlencoded
                              </option>
                            </select>
                          </div>
                        </div>

                        <div className="card-grid-2">
                          {ep.bodyType !== 'none' && (
                            <div className="form-group">
                              <label className="form-label">
                                Request Body Example ({ep.bodyType})
                              </label>
                              <textarea
                                rows={4}
                                className="form-input code-textarea"
                                value={ep.requestExample}
                                onChange={(e) =>
                                  updateEndpoint(ep.localId, {
                                    requestExample: e.target.value,
                                  })
                                }
                              />
                            </div>
                          )}

                          <div className="form-group">
                            <label className="form-label">
                              Query Parameters Example (JSON, optional)
                            </label>
                            <textarea
                              rows={4}
                              className="form-input code-textarea"
                              placeholder='{"city": "London", "days": 5}'
                              value={ep.queryParams}
                              onChange={(e) =>
                                updateEndpoint(ep.localId, { queryParams: e.target.value })
                              }
                            />
                          </div>

                          <div className="form-group">
                            <label className="form-label">
                              Response Example (200 OK JSON)
                            </label>
                            <textarea
                              rows={4}
                              className="form-input code-textarea"
                              value={ep.responseExample}
                              onChange={(e) =>
                                updateEndpoint(ep.localId, {
                                  responseExample: e.target.value,
                                })
                              }
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Section 4: Initial Subscription Plan */}
            <div className="studio-section">
              <div className="studio-section-head">
                <div>
                  <h2 className="studio-section-title">Subscription Plan</h2>
                  <p className="studio-section-sub">
                    Define rate limits, monthly quota, and pricing for consumers.
                  </p>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={createDefaultPlan}
                    onChange={(e) => setCreateDefaultPlan(e.target.checked)}
                  />
                  <span>Create default plan</span>
                </label>
              </div>

              {createDefaultPlan && (
                <div className="card-grid-4">
                  <div className="form-group">
                    <label htmlFor="plan-name" className="form-label">
                      Plan Name
                    </label>
                    <input
                      id="plan-name"
                      type="text"
                      className="form-input"
                      value={planName}
                      onChange={(e) => {
                        setPlanName(e.target.value);
                        setPlanSlug(slugify(e.target.value));
                      }}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="plan-rate" className="form-label">
                      Rate Limit (req/s)
                    </label>
                    <input
                      id="plan-rate"
                      type="number"
                      min="1"
                      className="form-input"
                      value={rateLimit}
                      onChange={(e) => setRateLimit(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="plan-monthly" className="form-label">
                      Monthly Quota
                    </label>
                    <input
                      id="plan-monthly"
                      type="number"
                      min="1"
                      className="form-input"
                      value={monthlyLimit}
                      onChange={(e) => setMonthlyLimit(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="plan-price" className="form-label">
                      Price ($/month)
                    </label>
                    <input
                      id="plan-price"
                      type="number"
                      min="0"
                      className="form-input"
                      value={priceMonthly}
                      onChange={(e) => setPriceMonthly(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 14, paddingTop: 12 }}>
              {progress && <span className="section-desc">{progress}</span>}
              <Link to="/catalog" className="btn btn-secondary">
                Cancel
              </Link>
              <button
                type="submit"
                className="btn btn-primary btn-lg"
                disabled={isSubmitting}
              >
                <Rocket size={17} />
                <span>{isSubmitting ? 'Publishing...' : 'Publish API Service'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
