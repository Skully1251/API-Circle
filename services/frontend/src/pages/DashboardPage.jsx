import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Copy,
  KeyRound,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { subscriptionService } from '../services/subscriptionService';
import { apiKeyService } from '../services/apiKeyService';
import { catalogService } from '../services/catalogService';

export default function DashboardPage() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const [subscriptions, setSubscriptions] = useState([]);
  const [keys, setKeys] = useState([]);
  const [myApis, setMyApis] = useState([]);
  const [catalogApis, setCatalogApis] = useState([]);
  const [plansByApiId, setPlansByApiId] = useState({});
  const [selectedPlanByApiId, setSelectedPlanByApiId] = useState({});
  const [apiSearch, setApiSearch] = useState('');
  const [selectedProvider, setSelectedProvider] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [subscribingApiId, setSubscribingApiId] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [newPlaintextKey, setNewPlaintextKey] = useState('');
  const [copied, setCopied] = useState(false);

  const isProvider =
    user?.roles?.includes('provider') || user?.roles?.includes('admin');

  const loadWorkspace = useCallback(async () => {
    if (!user?.id) return;
    setIsLoading(true);
    setError('');

    try {
      const [subData, keyData, publicApisData, apisData] = await Promise.all([
        subscriptionService
          .listConsumerSubscriptions(user.id)
          .catch(() => ({ items: [] })),
        apiKeyService
          .listConsumerKeys(user.id)
          .catch(() => ({ items: [] })),
        catalogService
          .listApis({ limit: 50 })
          .catch(() => ({ items: [] })),
        isProvider
          ? catalogService.listApis({ mine: true }).catch(() => ({ items: [] }))
          : Promise.resolve({ items: [] }),
      ]);

      const publicApis = Array.isArray(publicApisData?.items)
        ? publicApisData.items
        : [];
      const loadedSubs = subData?.subscriptions || subData?.items || [];
      const loadedKeys = keyData?.apiKeys || keyData?.items || [];

      setSubscriptions(Array.isArray(loadedSubs) ? loadedSubs : []);
      setKeys(Array.isArray(loadedKeys) ? loadedKeys : []);
      setCatalogApis(publicApis);
      setMyApis(Array.isArray(apisData?.items) ? apisData.items : []);

      // Fetch available subscription plans for each published API
      const planEntries = await Promise.all(
        publicApis.map(async (api) => {
          const res = await subscriptionService
            .listApiPlans(api.id)
            .catch(() => ({ plans: [] }));
          const plans = res?.plans || res?.items || [];
          return [api.id, Array.isArray(plans) ? plans : []];
        })
      );

      const nextPlansMap = {};
      const nextSelectedPlans = {};
      for (const [apiId, plans] of planEntries) {
        nextPlansMap[apiId] = plans;
        if (plans.length > 0) {
          nextSelectedPlans[apiId] = plans[0].id;
        }
      }
      setPlansByApiId(nextPlansMap);
      setSelectedPlanByApiId((prev) => ({ ...nextSelectedPlans, ...prev }));
    } catch (err) {
      setError(err.message || 'Failed to load workspace data.');
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, isProvider]);

  useEffect(() => {
    if (isAuthenticated) {
      loadWorkspace();
    }
  }, [isAuthenticated, loadWorkspace]);

  const apiById = useMemo(() => {
    const map = {};
    for (const api of catalogApis) map[api.id] = api;
    for (const api of myApis) map[api.id] = api;
    return map;
  }, [catalogApis, myApis]);

  const activeSubscribedApiIds = useMemo(() => {
    const set = new Set();
    for (const sub of subscriptions) {
      if (sub.status === 'active') {
        set.add(sub.api_id || sub.apiId);
      }
    }
    return set;
  }, [subscriptions]);

  const providerIds = useMemo(() => {
    const set = new Set();
    for (const api of catalogApis) {
      if (api.provider_id) set.add(api.provider_id);
    }
    return Array.from(set);
  }, [catalogApis]);

  const filteredCatalogApis = useMemo(() => {
    const q = apiSearch.trim().toLowerCase();
    return catalogApis.filter((api) => {
      if (selectedProvider && api.provider_id !== selectedProvider) {
        return false;
      }
      if (!q) return true;
      return (
        api.name?.toLowerCase().includes(q) ||
        api.slug?.toLowerCase().includes(q) ||
        api.short_description?.toLowerCase().includes(q) ||
        api.description?.toLowerCase().includes(q)
      );
    });
  }, [catalogApis, apiSearch, selectedProvider]);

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

  async function handleSubscribe(api) {
    const planId = selectedPlanByApiId[api.id];
    if (!planId) {
      setError(`No subscription plan available for ${api.name}.`);
      return;
    }

    setError('');
    setSuccessMsg('');
    setSubscribingApiId(api.id);
    try {
      await subscriptionService.subscribe({
        consumerId: user.id,
        planId,
        apiId: api.id,
      });
      setSuccessMsg(`Subscribed to ${api.name}. You can now issue an API key below.`);
      await loadWorkspace();
    } catch (err) {
      setError(err.message || 'Failed to subscribe to API.');
    } finally {
      setSubscribingApiId(null);
    }
  }

  async function handleIssueKey(sub) {
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiKeyService.issueKey({
        subscriptionId: sub.id,
        apiId: sub.api_id || sub.apiId,
        name: `key-${Date.now().toString().slice(-4)}`,
      });
      if (res?.apiKey) setNewPlaintextKey(res.apiKey);
      await loadWorkspace();
    } catch (err) {
      setError(err.message || 'Failed to issue API key.');
    }
  }

  async function handleRotateKey(id) {
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiKeyService.rotateKey(id);
      if (res?.apiKey) setNewPlaintextKey(res.apiKey);
      await loadWorkspace();
    } catch (err) {
      setError(err.message || 'Failed to rotate API key.');
    }
  }

  async function handleRevokeKey(id) {
    setError('');
    setSuccessMsg('');
    try {
      await apiKeyService.revokeKey(id);
      await loadWorkspace();
    } catch (err) {
      setError(err.message || 'Failed to revoke API key.');
    }
  }

  async function handleCancelSub(id) {
    setError('');
    setSuccessMsg('');
    try {
      await subscriptionService.cancelSubscription(id);
      await loadWorkspace();
    } catch (err) {
      setError(err.message || 'Failed to cancel subscription.');
    }
  }

  function handleCopy() {
    navigator.clipboard.writeText(newPlaintextKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="section" style={{ paddingTop: 40 }}>
      <div className="container">
        <div className="catalog-header">
          <div>
            <div className="section-eyebrow">Developer Workspace</div>
            <h1 className="section-title">My Subscriptions &amp; Keys</h1>
            <p className="section-desc">
              Signed in as <strong>{user.email}</strong> ({user.roles?.join(', ')})
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Link to="/catalog" className="btn btn-secondary">
              <Compass size={16} />
              <span>Explore Full Catalog</span>
            </Link>
            <Link to="/create-api" className="btn btn-primary">
              <Plus size={17} />
              <span>Create API Service</span>
            </Link>
          </div>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 24 }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="alert alert-success" role="status" style={{ marginBottom: 24 }}>
            <CheckCircle2 size={18} />
            <span>{successMsg}</span>
          </div>
        )}

        {newPlaintextKey && (
          <div className="alert alert-success" style={{ marginBottom: 24, flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={18} />
              <strong>New API Key Issued (shown only once):</strong>
            </div>
            <div className="token-box" style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <span>{newPlaintextKey}</span>
              <button type="button" className="btn btn-secondary" onClick={handleCopy}>
                <Copy size={14} />
                <span>{copied ? 'Copied!' : 'Copy'}</span>
              </button>
            </div>
          </div>
        )}

        {isLoading ? (
          <p className="section-desc">Loading workspace...</p>
        ) : (
          <div className="form-stack" style={{ gap: 28 }}>
            {/* Subscribe to Provider APIs directly from Dashboard */}
            <div className="feature-card">
              <div className="catalog-header" style={{ marginBottom: 18 }}>
                <div>
                  <h2 className="card-title" style={{ margin: 0 }}>
                    Subscribe to Provider APIs
                  </h2>
                  <p className="card-text" style={{ marginTop: 4 }}>
                    Filter by provider or search published API services to subscribe directly.
                  </p>
                </div>
              </div>

              <div className="card-grid-2" style={{ marginBottom: 18, gap: 12 }}>
                <div className="search-bar">
                  <Search size={17} className="search-icon" />
                  <input
                    type="text"
                    className="form-input search-input"
                    placeholder="Search provider APIs by name or slug..."
                    value={apiSearch}
                    onChange={(e) => setApiSearch(e.target.value)}
                  />
                </div>

                <select
                  aria-label="Filter by provider"
                  className="form-input"
                  value={selectedProvider}
                  onChange={(e) => setSelectedProvider(e.target.value)}
                >
                  <option value="">All Providers ({providerIds.length})</option>
                  {providerIds.map((pid) => (
                    <option key={pid} value={pid}>
                      Provider {pid.slice(0, 8)}...
                    </option>
                  ))}
                </select>
              </div>

              {filteredCatalogApis.length === 0 ? (
                <p className="card-text">
                  No published provider APIs found matching your filter.
                </p>
              ) : (
                <div className="detail-list">
                  {filteredCatalogApis.map((api) => {
                    const plans = plansByApiId[api.id] || [];
                    const isSubscribed = activeSubscribedApiIds.has(api.id);

                    return (
                      <div key={api.id} className="detail-list-item">
                        <div style={{ flex: '1 1 260px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <Link to={`/apis/${api.slug}`} style={{ fontWeight: 600 }}>
                              {api.name}
                            </Link>
                            <span className="category-slug">/{api.slug}</span>
                            {api.provider_id && (
                              <span className="badge badge-neutral">
                                Provider {api.provider_id.slice(0, 8)}
                              </span>
                            )}
                          </div>
                          <p className="card-text" style={{ fontSize: '0.84rem', marginTop: 4 }}>
                            {api.short_description || api.description || 'No description provided.'}
                          </p>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          {api.provider_id === user.id ? (
                            <span className="badge badge-neutral">Your API</span>
                          ) : isSubscribed ? (
                            <span className="badge badge-published">Subscribed</span>
                          ) : plans.length > 0 ? (
                            <>
                              <select
                                aria-label={`Select plan for ${api.name}`}
                                className="form-input"
                                style={{ width: 'auto', minWidth: 170, padding: '8px 10px' }}
                                value={selectedPlanByApiId[api.id] || ''}
                                onChange={(e) =>
                                  setSelectedPlanByApiId((prev) => ({
                                    ...prev,
                                    [api.id]: e.target.value,
                                  }))
                                }
                              >
                                {plans.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} (${Number(p.price_monthly || 0).toFixed(0)}/mo)
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={subscribingApiId === api.id}
                                onClick={() => handleSubscribe(api)}
                              >
                                {subscribingApiId === api.id ? 'Subscribing...' : 'Subscribe'}
                              </button>
                            </>
                          ) : (
                            <span className="card-text" style={{ fontSize: '0.82rem' }}>
                              No plans yet
                            </span>
                          )}

                          <Link to={`/apis/${api.slug}`} className="btn btn-secondary">
                            <span>Details</span>
                            <ArrowRight size={14} />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Provider's Published APIs */}
            {isProvider && (
              <div className="feature-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                  <h2 className="card-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Layers size={18} />
                    <span>My Published APIs ({myApis.length})</span>
                  </h2>
                  <Link to="/create-api" className="btn btn-secondary">
                    <Plus size={15} />
                    <span>New API</span>
                  </Link>
                </div>

                {myApis.length === 0 ? (
                  <p className="card-text">You haven&apos;t created any APIs yet.</p>
                ) : (
                  <div className="detail-list">
                    {myApis.map((api) => (
                      <div key={api.id} className="detail-list-item">
                        <div>
                          <Link to={`/apis/${api.slug}`} style={{ fontWeight: 600 }}>
                            {api.name}
                          </Link>
                          <div className="category-slug">/{api.slug}</div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span className={`badge badge-${api.status}`}>{api.status}</span>
                          <Link to={`/apis/${api.slug}`} className="btn btn-secondary">
                            View
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Subscriptions */}
            <div className="feature-card">
              <h2 className="card-title">Active Subscriptions ({subscriptions.length})</h2>
              {subscriptions.length === 0 ? (
                <p className="card-text">
                  No subscriptions yet. Select a provider API above or{' '}
                  <Link to="/catalog" style={{ color: '#a5b4fc' }}>
                    browse the full API Catalog
                  </Link>{' '}
                  to subscribe to a plan.
                </p>
              ) : (
                <div className="detail-list">
                  {subscriptions.map((sub) => {
                    const apiId = sub.api_id || sub.apiId;
                    const linkedApi = apiById[apiId];
                    return (
                      <div key={sub.id} className="detail-list-item">
                        <div>
                          <strong>
                            {linkedApi ? linkedApi.name : `API: ${apiId}`}
                          </strong>
                          <div className="card-text" style={{ fontSize: '0.82rem' }}>
                            {linkedApi && (
                              <>
                                <code>/{linkedApi.slug}</code> &bull;{' '}
                              </>
                            )}
                            Subscription: <code>{sub.id.slice(0, 8)}...</code> &bull; Status:{' '}
                            <strong>{sub.status}</strong>
                          </div>
                        </div>
                        {sub.status === 'active' && (
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-primary"
                              onClick={() => handleIssueKey(sub)}
                            >
                              <KeyRound size={15} />
                              <span>Issue Key</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => handleCancelSub(sub.id)}
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* API Keys */}
            <div className="feature-card">
              <h2 className="card-title">API Keys ({keys.length})</h2>
              {keys.length === 0 ? (
                <p className="card-text">
                  No API keys issued yet. Subscribe to an API and click &ldquo;Issue Key&rdquo;.
                </p>
              ) : (
                <div className="detail-list">
                  {keys.map((k) => (
                    <div key={k.id} className="detail-list-item">
                      <div>
                        <strong>{k.name || 'API Key'}</strong>
                        <div className="category-slug">
                          Prefix: {k.key_prefix || k.keyPrefix} &bull; Status: {k.status}
                        </div>
                      </div>
                      {k.status === 'active' && (
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => handleRotateKey(k.id)}
                          >
                            <RefreshCw size={14} />
                            <span>Rotate</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => handleRevokeKey(k.id)}
                          >
                            <Trash2 size={14} />
                            <span>Revoke</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
