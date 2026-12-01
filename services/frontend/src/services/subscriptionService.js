import { apiRequest } from './httpClient';

export const subscriptionService = {
  listApiPlans(apiId) {
    return apiRequest(`/api/v1/apis/${apiId}/plans`, {
      method: 'GET',
    });
  },

  createApiPlan(apiId, payload) {
    return apiRequest(`/api/v1/apis/${apiId}/plans`, {
      method: 'POST',
      auth: true,
      body: payload,
    });
  },

  subscribe({ consumerId, planId, apiId, billingCycle = 'monthly' }) {
    return apiRequest('/api/v1/subscriptions', {
      method: 'POST',
      auth: true,
      body: { consumerId, planId, apiId, billingCycle },
    });
  },

  listConsumerSubscriptions(consumerId) {
    return apiRequest(`/api/v1/subscriptions/consumer/${consumerId}`, {
      method: 'GET',
      auth: true,
    });
  },

  cancelSubscription(id) {
    return apiRequest(`/api/v1/subscriptions/${id}/cancel`, {
      method: 'POST',
      auth: true,
    });
  },
};
