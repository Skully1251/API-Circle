import { config } from '../config/env';

export class ApiError extends Error {
  constructor(message, status, code = 'API_ERROR', details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let refreshPromise = null;

function getStoredTokens() {
  try {
    const raw = localStorage.getItem(config.tokenStorageKey);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setStoredTokens(tokens) {
  try {
    if (!tokens) {
      localStorage.removeItem(config.tokenStorageKey);
    } else {
      localStorage.setItem(config.tokenStorageKey, JSON.stringify(tokens));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

async function parseJsonSafe(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

async function attemptTokenRefresh() {
  if (refreshPromise) return refreshPromise;

  const stored = getStoredTokens();
  if (!stored?.refreshToken) return null;

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${config.apiBaseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: stored.refreshToken }),
      });

      if (!response.ok) {
        setStoredTokens(null);
        return null;
      }

      const data = await parseJsonSafe(response);
      if (!data?.accessToken) {
        setStoredTokens(null);
        return null;
      }

      const nextTokens = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken || stored.refreshToken,
      };
      setStoredTokens(nextTokens);
      return nextTokens.accessToken;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequest(path, options = {}) {
  const {
    method = 'GET',
    body,
    headers = {},
    auth = false,
    retryOnUnauthorized = true,
  } = options;

  const requestHeaders = {
    Accept: 'application/json',
    ...(config.apiBaseUrl.includes('ngrok') ? { 'ngrok-skip-browser-warning': 'true' } : {}),
    ...headers,
  };

  if (body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json';
  }

  if (auth) {
    const stored = getStoredTokens();
    if (stored?.accessToken) {
      requestHeaders.Authorization = `Bearer ${stored.accessToken}`;
    }
  }

  const response = await fetch(`${config.apiBaseUrl}${path}`, {
    method,
    headers: requestHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (
    response.status === 401 &&
    auth &&
    retryOnUnauthorized &&
    !path.includes('/auth/login') &&
    !path.includes('/auth/refresh')
  ) {
    const newAccessToken = await attemptTokenRefresh();
    if (newAccessToken) {
      return apiRequest(path, {
        ...options,
        retryOnUnauthorized: false,
      });
    }
  }

  const data = await parseJsonSafe(response);

  if (!response.ok) {
    const message =
      data?.error ||
      data?.message ||
      `Request failed with status ${response.status}`;
    const code = data?.code || 'REQUEST_FAILED';
    throw new ApiError(message, response.status, code, data);
  }

  return data;
}

export const tokenStorage = {
  get: getStoredTokens,
  set: setStoredTokens,
  clear: () => setStoredTokens(null),
};
