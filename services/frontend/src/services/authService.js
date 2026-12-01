import { apiRequest } from './httpClient';

export const authService = {
  register({ email, password, role = 'consumer' }) {
    return apiRequest('/api/v1/auth/register', {
      method: 'POST',
      body: { email, password, role },
    });
  },

  login({ email, password }) {
    return apiRequest('/api/v1/auth/login', {
      method: 'POST',
      body: { email, password },
    });
  },

  logout(refreshToken) {
    return apiRequest('/api/v1/auth/logout', {
      method: 'POST',
      auth: true,
      body: refreshToken ? { refreshToken } : {},
    });
  },

  getMe() {
    return apiRequest('/api/v1/auth/me', {
      method: 'GET',
      auth: true,
    });
  },
};
