const rawBaseUrl = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export const config = {
  apiBaseUrl: rawBaseUrl,
  gatewayPublicUrl: rawBaseUrl || 'http://localhost:3000',
  tokenStorageKey: 'api_circle_auth',
};
