'use strict';

process.env.NODE_ENV = 'test';
const { describe, it, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const db = require('../src/config/db');
const { redis } = require('../src/config/redis');
const User = require('../src/models/User');
const Role = require('../src/models/Role');
const RefreshToken = require('../src/models/RefreshToken');
const adminUserService = require('../src/services/adminUserService');
const app = require('../src/app');

const USER_ID = '11111111-1111-1111-1111-111111111111';
const ADMIN_ID = '99999999-9999-9999-9999-999999999999';

function createMockClient({ userExists = true, roleExists = true, currentRoles = [{ id: 'r-consumer', name: 'consumer' }] } = {}) {
  const queries = [];
  return {
    queries,
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return { rows: [] };
      }
      if (sql.includes('FROM auth.users WHERE id = $1')) {
        return { rows: userExists ? [{ id: USER_ID, email: 'user@apicircle.com' }] : [] };
      }
      if (sql.includes('FROM auth.roles WHERE name = $1')) {
        return { rows: roleExists ? [{ id: `r-${params[0]}`, name: params[0] }] : [] };
      }
      if (sql.includes('FROM auth.roles r') && sql.includes('JOIN auth.user_roles ur')) {
        return { rows: currentRoles };
      }
      return { rows: [] };
    },
    release() {},
  };
}

async function requestApp(method, path, { body } = {}) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, body: json };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

describe('AdminUserService (Role & Status Management)', () => {
  beforeEach(() => {
    mock.restoreAll();
  });

  it('adds provider role to a consumer user and invalidates Redis cache', async () => {
    const client = createMockClient({
      currentRoles: [{ id: 'r-consumer', name: 'consumer' }],
    });
    mock.method(db.pool, 'connect', async () => client);
    const delSpy = mock.method(redis, 'del', async () => 1);

    const result = await adminUserService.addRoleToUser({
      userId: USER_ID,
      roleName: 'provider',
      assignedBy: ADMIN_ID,
    });

    assert.deepEqual(result, {
      userId: USER_ID,
      email: 'user@apicircle.com',
      roles: ['consumer', 'provider'],
    });
    assert.equal(delSpy.mock.calls.length, 1);
    assert.ok(client.queries.some((q) => q.sql.includes('INSERT INTO auth.user_roles')));
  });

  it('rejects adding a role that the user already has (409 ROLE_ALREADY_ASSIGNED)', async () => {
    const client = createMockClient({
      currentRoles: [{ id: 'r-consumer', name: 'consumer' }],
    });
    mock.method(db.pool, 'connect', async () => client);

    await assert.rejects(
      () => adminUserService.addRoleToUser({ userId: USER_ID, roleName: 'consumer' }),
      (err) => err.statusCode === 409 && err.code === 'ROLE_ALREADY_ASSIGNED'
    );
  });

  it('rejects adding non-manageable roles like admin (400 INVALID_ROLE)', async () => {
    await assert.rejects(
      () => adminUserService.addRoleToUser({ userId: USER_ID, roleName: 'admin' }),
      (err) => err.statusCode === 400 && err.code === 'INVALID_ROLE'
    );
  });

  it('removes provider role when user has both consumer and provider roles', async () => {
    const client = createMockClient({
      currentRoles: [
        { id: 'r-consumer', name: 'consumer' },
        { id: 'r-provider', name: 'provider' },
      ],
    });
    mock.method(db.pool, 'connect', async () => client);
    const delSpy = mock.method(redis, 'del', async () => 1);

    const result = await adminUserService.removeRoleFromUser({
      userId: USER_ID,
      roleName: 'provider',
    });

    assert.deepEqual(result, {
      userId: USER_ID,
      email: 'user@apicircle.com',
      roles: ['consumer'],
    });
    assert.equal(delSpy.mock.calls.length, 1);
    assert.ok(client.queries.some((q) => q.sql.includes('DELETE FROM auth.user_roles')));
  });

  it('prevents removing the user only remaining role (400 CANNOT_REMOVE_LAST_ROLE)', async () => {
    const client = createMockClient({
      currentRoles: [{ id: 'r-consumer', name: 'consumer' }],
    });
    mock.method(db.pool, 'connect', async () => client);

    await assert.rejects(
      () => adminUserService.removeRoleFromUser({ userId: USER_ID, roleName: 'consumer' }),
      (err) => err.statusCode === 400 && err.code === 'CANNOT_REMOVE_LAST_ROLE'
    );
  });

  it('rejects removing a role the user does not have (404 ROLE_NOT_ASSIGNED)', async () => {
    const client = createMockClient({
      currentRoles: [{ id: 'r-consumer', name: 'consumer' }],
    });
    mock.method(db.pool, 'connect', async () => client);

    await assert.rejects(
      () => adminUserService.removeRoleFromUser({ userId: USER_ID, roleName: 'provider' }),
      (err) => err.statusCode === 404 && err.code === 'ROLE_NOT_ASSIGNED'
    );
  });

  it('suspends user and revokes all refresh tokens', async () => {
    mock.method(User, 'updateActiveStatus', async () => ({
      id: USER_ID,
      email: 'user@apicircle.com',
      is_email_verified: true,
      is_active: false,
      last_login_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
    const revokeSpy = mock.method(RefreshToken, 'revokeAllForUser', async () => {});
    mock.method(Role, 'findByUserId', async () => [{ name: 'consumer' }]);

    const updated = await adminUserService.updateUserStatus({ userId: USER_ID, isActive: false });
    assert.equal(updated.isActive, false);
    assert.equal(revokeSpy.mock.calls.length, 1);
  });

  it('exposes /api/v1/internal/users/:userId/roles HTTP endpoints', async () => {
    const client = createMockClient({
      currentRoles: [{ id: 'r-consumer', name: 'consumer' }],
    });
    mock.method(db.pool, 'connect', async () => client);
    mock.method(redis, 'del', async () => 1);

    const res = await requestApp('POST', `/api/v1/internal/users/${USER_ID}/roles`, {
      body: { role: 'provider', assignedBy: ADMIN_ID },
    });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.roles, ['consumer', 'provider']);
  });
});
