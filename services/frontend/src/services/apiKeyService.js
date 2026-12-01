import { apiRequest } from './httpClient';

export const apiKeyService = {
  issueKey({ subscriptionId, apiId, name }) {
    return apiRequest('/api/v1/api-keys', {
      method: 'POST',
      auth: true,
      body: { subscriptionId, apiId, name },
    });
  },

  listConsumerKeys(consumerId) {
    return apiRequest(`/api/v1/api-keys/consumer/${consumerId}`, {
      method: 'GET',
      auth: true,
    });
  },

  rotateKey(id) {
    return apiRequest(`/api/v1/api-keys/${id}/rotate`, {
      method: 'POST',
      auth: true,
    });
  },

  revokeKey(id) {
    return apiRequest(`/api/v1/api-keys/${id}`, {
      method: 'DELETE',
      auth: true,
    });
  },
};
