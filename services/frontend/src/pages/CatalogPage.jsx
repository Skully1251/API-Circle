import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Layers,
  Plus,
  Search,
  Tag,
  X,
} from 'lucide-react';
import { catalogService } from '../services/catalogService';

export default function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCategory = searchParams.get('category') || '';
  const initialSearch = searchParams.get('search') || '';

  const [searchInput, setSearchInput] = useState(initialSearch);
  const [activeSearch, setActiveSearch] = useState(initialSearch);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);

  const [categories, setCategories] = useState([]);
  const [apis, setApis] = useState([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    catalogService
      .listCategories({ flat: true })
      .then((data) => {
        if (active && Array.isArray(data?.items)) {
          setCategories(data.items);
        }
      })
      .catch(() => {
        // Non-blocking if categories fail to load
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const catParam = searchParams.get('category') || '';
    const searchParam = searchParams.get('search') || '';
    setSelectedCategory(catParam);
    setActiveSearch(searchParam);
    setSearchInput(searchParam);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError('');

    catalogService
      .listApis({
        search: activeSearch,
        category: selectedCategory,
        limit: 30,
      })
      .then((data) => {
        if (!active) return;
        const items = Array.isArray(data?.items) ? data.items : [];
        setApis(items);
        setTotal(typeof data?.total === 'number' ? data.total : items.length);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Failed to load API catalog.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeSearch, selectedCategory]);

  function updateFilters(nextSearch, nextCategory) {
    const nextParams = new URLSearchParams();
    if (nextSearch.trim()) nextParams.set('search', nextSearch.trim());
    if (nextCategory) nextParams.set('category', nextCategory);
    setSearchParams(nextParams);
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    updateFilters(searchInput, selectedCategory);
  }

  function handleClearFilters() {
    setSearchInput('');
    updateFilters('', '');
  }

  return (
    <section className="section" style={{ paddingTop: 48 }}>
      <div className="container">
        <div className="catalog-header">
          <div>
            <div className="section-eyebrow">API Marketplace</div>
            <h1 className="section-title">Explore Developer APIs</h1>
            <p className="section-desc">
              Search published APIs, inspect endpoints and versions, and
              subscribe to start making gateway calls.
            </p>
          </div>

          <Link to="/create-api" className="btn btn-primary btn-lg">
            <Plus size={18} />
            <span>Create API Service</span>
          </Link>
        </div>

        {/* Search & Filter Bar */}
        <div className="catalog-controls">
          <form className="search-bar" onSubmit={handleSearchSubmit}>
            <Search size={18} className="search-icon" />
            <input
              type="text"
              className="form-input search-input"
              placeholder="Search APIs by name, description, or slug..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            {(searchInput || selectedCategory) && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={handleClearFilters}
                title="Clear filters"
              >
                <X size={16} />
                <span>Clear</span>
              </button>
            )}
            <button type="submit" className="btn btn-primary">
              Search
            </button>
          </form>

          {categories.length > 0 && (
            <div className="filter-pills" role="group" aria-label="Filter by category">
              <button
                type="button"
                className={`filter-pill ${selectedCategory === '' ? 'active' : ''}`}
                onClick={() => updateFilters(activeSearch, '')}
              >
                All Categories
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id || cat.slug}
                  type="button"
                  className={`filter-pill ${
                    selectedCategory === cat.slug ? 'active' : ''
                  }`}
                  onClick={() => updateFilters(activeSearch, cat.slug)}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 24 }}>
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        <div className="results-meta">
          <span>
            {isLoading
              ? 'Loading APIs...'
              : `Showing ${apis.length} of ${total} published API${total === 1 ? '' : 's'}`}
          </span>
        </div>

        {!isLoading && apis.length === 0 ? (
          <div className="empty-state">
            <Layers size={36} className="empty-state-icon" />
            <h3>No matching APIs found</h3>
            <p>
              {activeSearch || selectedCategory
                ? 'Try adjusting your search query or clearing category filters.'
                : 'No published APIs are in the catalog yet. Be the first to publish one!'}
            </p>
            <div className="empty-state-actions">
              {(activeSearch || selectedCategory) && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleClearFilters}
                >
                  Reset Filters
                </button>
              )}
              <Link to="/create-api" className="btn btn-primary">
                <Plus size={16} />
                <span>Create API Service</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="card-grid-3">
            {apis.map((api) => (
              <article key={api.id} className="category-card">
                <div>
                  <div className="api-card-top">
                    <span className="category-slug">/{api.slug}</span>
                    <span className={`badge badge-${api.status || 'published'}`}>
                      {api.status || 'published'}
                    </span>
                  </div>
                  <h3 className="card-title" style={{ marginTop: 8 }}>
                    {api.name}
                  </h3>
                  <p className="card-text">
                    {api.short_description ||
                      api.description ||
                      'Explore endpoints, documentation, and pricing plans.'}
                  </p>

                  {Array.isArray(api.tags) && api.tags.length > 0 && (
                    <div className="tag-list">
                      {api.tags.slice(0, 3).map((tag) => (
                        <span key={tag} className="tag-chip">
                          <Tag size={11} />
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <Link to={`/apis/${api.slug}`} className="btn btn-secondary">
                  <span>Inspect &amp; Subscribe</span>
                  <ArrowRight size={15} />
                </Link>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
