import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Plus, Rocket, ShieldAlert } from 'lucide-react';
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

export default function CreateApiPage() {
  const navigate = useNavigate();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const [categories, setCategories] = useState([]);

  // Core API metadata
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [status, setStatus] = useState('published');
  const [tagsInput, setTagsInput] = useState('');

  // Initial Version
  const [version, setVersion] = useState('v1');
  const [baseUrl, setBaseUrl] = useState('');

  // Initial Endpoint
  const [endpointMethod, setEndpointMethod] = useState('GET');
  const [endpointPath, setEndpointPath] = useState('');
  const [endpointSummary, setEndpointSummary] = useState('');

  // Default Plan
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

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setProgress('');

    if (!name.trim() || !slug.trim()) {
      setError('API Name and Slug are required.');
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

      if (endpointPath.trim()) {
        setProgress('Registering initial endpoint...');
        await catalogService.createEndpoint(createdApi.id, {
          version_id: createdVersion?.id,
          method: endpointMethod,
          path: endpointPath.trim().startsWith('/')
            ? endpointPath.trim()
            : `/${endpointPath.trim()}`,
          summary: endpointSummary.trim() || undefined,
        });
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
      <div className="container" style={{ maxWidth: 820 }}>
        <Link to="/catalog" className="btn btn-ghost" style={{ marginBottom: 16 }}>
          <ArrowLeft size={16} />
          <span>Back to Catalog</span>
        </Link>

        <div className="section-header" style={{ marginBottom: 28 }}>
          <div className="section-eyebrow">Provider Studio</div>
          <h1 className="section-title">Create API Service</h1>
          <p className="section-desc">
            Register your API in <code>api-catalog-service</code>, configure its
            upstream version and endpoint, and attach a subscription plan.
          </p>
        </div>

        {!canPublish ? (
          <div className="feature-card">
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
                Browse API Catalog
              </Link>
            </div>
          </div>
        ) : (
          <form className="form-stack" onSubmit={handleSubmit}>
            {error && (
              <div className="alert alert-error" role="alert">
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{error}</span>
              </div>
            )}

            {/* Section 1: Metadata */}
            <div className="feature-card form-stack">
              <h2 className="card-title">1. API Details</h2>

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

              <div className="form-group">
                <label htmlFor="api-desc" className="form-label">
                  Full Description
                </label>
                <textarea
                  id="api-desc"
                  rows={3}
                  className="form-input"
                  placeholder="Describe authentication, rate limits, and use cases..."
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

            {/* Section 2: Version & Upstream */}
            <div className="feature-card form-stack">
              <h2 className="card-title">2. Initial Version &amp; Upstream (Optional)</h2>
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

              <div className="card-grid-3">
                <div className="form-group">
                  <label htmlFor="ep-method" className="form-label">
                    Sample Endpoint Method
                  </label>
                  <select
                    id="ep-method"
                    className="form-input"
                    value={endpointMethod}
                    onChange={(e) => setEndpointMethod(e.target.value)}
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                    <option value="PUT">PUT</option>
                    <option value="DELETE">DELETE</option>
                    <option value="PATCH">PATCH</option>
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="ep-path" className="form-label">
                    Sample Endpoint Path
                  </label>
                  <input
                    id="ep-path"
                    type="text"
                    className="form-input"
                    placeholder="/forecast"
                    value={endpointPath}
                    onChange={(e) => setEndpointPath(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="ep-summary" className="form-label">
                    Endpoint Summary
                  </label>
                  <input
                    id="ep-summary"
                    type="text"
                    className="form-input"
                    placeholder="Get 7-day forecast"
                    value={endpointSummary}
                    onChange={(e) => setEndpointSummary(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Default Plan */}
            <div className="feature-card form-stack">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h2 className="card-title" style={{ margin: 0 }}>
                  3. Initial Subscription Plan
                </h2>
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
                <div className="card-grid-3">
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
                      Rate Limit (req/sec)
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

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 14 }}>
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
