const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || '';

export const config = {
  apiBaseUrl: rawBaseUrl.replace(/\/+$/, ''),
  tokenStorageKey: 'api_circle_auth',
};
