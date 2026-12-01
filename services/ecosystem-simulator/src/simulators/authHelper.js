'use strict';

const config = require('../config/env');

async function ensureUserAuthenticated(client, { email, password = config.defaultPassword, role }) {
  const regRes = await client.request('/api/v1/auth/register', {
    method: 'POST',
    body: { email, password, role },
  });

  if (regRes.status !== 201 && regRes.status !== 409) {
    throw new Error(
      `Failed to register ${role} '${email}': ${regRes.status} ${JSON.stringify(regRes.data)}`
    );
  }

  const loginRes = await client.request('/api/v1/auth/login', {
    method: 'POST',
    body: { email, password },
  });

  if (!loginRes.ok || !loginRes.data?.accessToken) {
    throw new Error(
      `Failed to login ${role} '${email}': ${loginRes.status} ${JSON.stringify(loginRes.data)}`
    );
  }

  return {
    user: loginRes.data.user,
    accessToken: loginRes.data.accessToken,
    refreshToken: loginRes.data.refreshToken,
  };
}

module.exports = { ensureUserAuthenticated };
