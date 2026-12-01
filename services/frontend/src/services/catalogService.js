import { apiRequest } from './httpClient';

export const catalogService = {
  listCategories({ flat = false } = {}) {
    const query = flat ? '?flat=true' : '';
    return apiRequest(`/api/v1/marketplace/categories${query}`, {
      method: 'GET',
    });
  },

  listApis({ search = '', category = '', mine = false, limit = 24, offset = 0 } = {}) {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (category) params.set('category', category);
    if (mine) params.set('mine', 'true');
    params.set('limit', String(limit));
    params.set('offset', String(offset));

    return apiRequest(`/api/v1/apis?${params.toString()}`, {
      method: 'GET',
      auth: mine,
    });
  },

  getApiDetails(idOrSlug) {
    return apiRequest(`/api/v1/apis/${encodeURIComponent(idOrSlug)}`, {
      method: 'GET',
      auth: true,
    });
  },

  createApi(payload) {
    return apiRequest('/api/v1/apis', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  },

  updateApi(apiId, payload) {
    return apiRequest(`/api/v1/apis/${apiId}`, {
      method: 'PUT',
      auth: true,
      body: payload,
    });
  },

  createVersion(apiId, payload) {
    return apiRequest(`/api/v1/apis/${apiId}/versions`, {
      method: 'POST',
      auth: true,
      body: payload,
    });
  },

  createEndpoint(apiId, payload) {
    return apiRequest(`/api/v1/apis/${apiId}/endpoints`, {
      method: 'POST',
      auth: true,
      body: payload,
    });
  },
};
