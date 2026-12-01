'use strict';

process.env.NODE_ENV = 'test';
const { describe, it, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const config = require('../src/config/env');
const { redis, authRedis } = require('../src/config/redis');
const rabbitmq = require('../src/utils/rabbitmq');
const serviceClient = require('../src/utils/serviceClient');

const AuditLog = require('../src/models/AuditLog');
const ModerationAction = require('../src/models/ModerationAction');
const PlatformSetting = require('../src/models/PlatformSetting');
const SecurityAlert = require('../src/models/SecurityAlert');

const app = require('../src/app');

const ADMIN_ID = '99999999-9999-9999-9999-999999999999';
const USER_ID = '11111111-1111-1111-1111-111111111111';
const API_ID = '22222222-2222-2222-2222-222222222222';
const MOD_ID = '33333333-3333-3333-3333-333333333333';
const ALERT_ID = '44444444-4444-4444-4444-444444444444';

function signTestJwt({ userId = ADMIN_ID, email = 'admin@apicircle.com', roles = ['admin'] } = {}) {
  return jwt.sign({ email, roles }, config.jwt.secret, {
    subject: userId,
    issuer: config.jwt.issuer,
    expiresIn: '15m',
  });
}

async function requestApp(method, path, { headers = {}, body } = {}) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, body: json };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

describe('Admin Service Authentication & Authorization', () => {
  beforeEach(() => {
    mock.restoreAll();
    mock.method(authRedis, 'get', async () => null);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await requestApp('GET', '/api/v1/admin/users');
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'UNAUTHORIZED');
  });

  it('rejects non-admin users with 403 FORBIDDEN', async () => {
    const token = signTestJwt({ userId: USER_ID, email: 'user@apicircle.com', roles: ['consumer'] });
    const res = await requestApp('GET', '/api/v1/admin/users', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'FORBIDDEN');
  });

  it('rejects blacklisted tokens with 401 TOKEN_REVOKED', async () => {
    mock.method(authRedis, 'get', async () => '1');
    const token = signTestJwt();
    const res = await requestApp('GET', '/api/v1/admin/users', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'TOKEN_REVOKED');
  });
});

describe('Admin Service User & Role Management', () => {
  let adminToken;

  beforeEach(() => {
    mock.restoreAll();
    adminToken = signTestJwt();
    mock.method(authRedis, 'get', async () => null);
    mock.method(rabbitmq, 'publishAuditEvent', async () => true);
    mock.method(rabbitmq, 'publishNotification', async () => true);
  });

  it('adds provider role to a user, records audit log, and dispatches notification', async () => {
    mock.method(serviceClient, 'requestService', async () => ({
      userId: USER_ID,
      email: 'user@apicircle.com',
      roles: ['consumer', 'provider'],
    }));
    const auditSpy = mock.method(AuditLog, 'create', async (entry) => ({
      id: 'audit-1',
      actor_id: entry.actorId,
      action: entry.action,
      resource_type: entry.resourceType,
      resource_id: entry.resourceId,
      target_user_id: entry.targetUserId,
      status: 'success',
      created_at: new Date().toISOString(),
    }));
    const notifSpy = mock.method(rabbitmq, 'publishNotification', async () => true);

    const res = await requestApp('POST', `/api/v1/admin/users/${USER_ID}/roles`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { role: 'provider' },
    });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.roles, ['consumer', 'provider']);
    assert.equal(auditSpy.mock.calls.length, 1);
    assert.equal(auditSpy.mock.calls[0].arguments[0].action, 'user.role.add');
    assert.equal(notifSpy.mock.calls.length, 1);
  });

  it('rejects assigning disallowed role like admin with 400 INVALID_ROLE', async () => {
    const res = await requestApp('POST', `/api/v1/admin/users/${USER_ID}/roles`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { role: 'admin' },
    });

    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'INVALID_ROLE');
  });

  it('removes a role when user has multiple roles and records audit log', async () => {
    mock.method(serviceClient, 'requestService', async () => ({
      userId: USER_ID,
      email: 'user@apicircle.com',
      roles: ['consumer'],
    }));
    const auditSpy = mock.method(AuditLog, 'create', async (entry) => ({
      id: 'audit-2',
      actor_id: entry.actorId,
      action: entry.action,
      resource_type: entry.resourceType,
      resource_id: entry.resourceId,
      target_user_id: entry.targetUserId,
      status: 'success',
      created_at: new Date().toISOString(),
    }));

    const res = await requestApp('DELETE', `/api/v1/admin/users/${USER_ID}/roles/provider`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.roles, ['consumer']);
    assert.equal(auditSpy.mock.calls[0].arguments[0].action, 'user.role.remove');
  });

  it('propagates 400 CANNOT_REMOVE_LAST_ROLE from auth-service', async () => {
    const AppError = require('../src/utils/AppError');
    mock.method(serviceClient, 'requestService', async () => {
      throw new AppError('Cannot remove the only remaining role from a user', 400, 'CANNOT_REMOVE_LAST_ROLE');
    });

    const res = await requestApp('DELETE', `/api/v1/admin/users/${USER_ID}/roles/consumer`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'CANNOT_REMOVE_LAST_ROLE');
  });
});

describe('Admin Service Moderation, Settings, Security & Audit', () => {
  let adminToken;

  beforeEach(() => {
    mock.restoreAll();
    adminToken = signTestJwt();
    mock.method(authRedis, 'get', async () => null);
    mock.method(rabbitmq, 'publishAuditEvent', async () => true);
    mock.method(rabbitmq, 'publishNotification', async () => true);
  });

  it('creates a moderation action, suspends user in auth-service, and logs audit', async () => {
    const svcSpy = mock.method(serviceClient, 'requestService', async () => ({ user: { id: USER_ID, isActive: false } }));
    mock.method(ModerationAction, 'create', async (data) => ({
      id: MOD_ID,
      target_type: data.targetType,
      target_id: data.targetId,
      action: data.action,
      reason: data.reason,
      status: data.status,
      moderator_id: data.moderatorId,
    }));
    mock.method(AuditLog, 'create', async (e) => ({ id: 'a-1', ...e, created_at: new Date().toISOString() }));

    const res = await requestApp('POST', '/api/v1/admin/moderation', {
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        targetType: 'user',
        targetId: USER_ID,
        action: 'suspend',
        reason: 'Abusive traffic',
      },
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.moderationAction.action, 'suspend');
    assert.equal(svcSpy.mock.calls.length, 1);
    assert.ok(svcSpy.mock.calls[0].arguments[1].includes(`/api/v1/internal/users/${USER_ID}/status`));
  });

  it('resolves an existing moderation action', async () => {
    mock.method(ModerationAction, 'findById', async () => ({
      id: MOD_ID,
      target_type: 'api',
      target_id: API_ID,
      status: 'active',
    }));
    mock.method(ModerationAction, 'resolve', async () => ({
      id: MOD_ID,
      status: 'resolved',
      resolved_by: ADMIN_ID,
    }));
    mock.method(AuditLog, 'create', async (e) => ({ id: 'a-2', ...e, created_at: new Date().toISOString() }));

    const res = await requestApp('PATCH', `/api/v1/admin/moderation/${MOD_ID}/resolve`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'resolved', resolutionNotes: 'Issue fixed by provider' },
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.moderationAction.status, 'resolved');
  });

  it('serves platform settings from Redis cache and invalidates on update', async () => {
    const cachedSettings = [{ key: 'maintenance_mode', value: { enabled: false } }];
    mock.method(redis, 'get', async () => JSON.stringify(cachedSettings));
    const dbSpy = mock.method(PlatformSetting, 'findAll', async () => []);

    const getRes = await requestApp('GET', '/api/v1/admin/settings', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(getRes.status, 200);
    assert.deepEqual(getRes.body.settings, cachedSettings);
    assert.equal(dbSpy.mock.calls.length, 0);

    mock.method(PlatformSetting, 'upsert', async (d) => ({ id: 's-1', ...d }));
    const delSpy = mock.method(redis, 'del', async () => 1);
    mock.method(AuditLog, 'create', async (e) => ({ id: 'a-3', ...e, created_at: new Date().toISOString() }));

    const putRes = await requestApp('PUT', '/api/v1/admin/settings/maintenance_mode', {
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { value: { enabled: true } },
    });
    assert.equal(putRes.status, 200);
    assert.equal(delSpy.mock.calls.length, 1);
  });

  it('creates and acknowledges security alerts', async () => {
    mock.method(SecurityAlert, 'create', async (d) => ({ id: ALERT_ID, ...d, status: 'open' }));
    const createRes = await requestApp('POST', '/api/v1/internal/security-alerts', {
      body: {
        alertType: 'brute_force_lockout',
        severity: 'high',
        title: 'Repeated failed logins',
        targetUserId: USER_ID,
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.securityAlert.status, 'open');

    mock.method(SecurityAlert, 'findById', async () => ({
      id: ALERT_ID,
      alert_type: 'brute_force_lockout',
      severity: 'high',
      target_user_id: USER_ID,
      status: 'open',
    }));
    mock.method(SecurityAlert, 'updateStatus', async () => ({
      id: ALERT_ID,
      status: 'acknowledged',
      acknowledged_by: ADMIN_ID,
    }));
    mock.method(AuditLog, 'create', async (e) => ({ id: 'a-4', ...e, created_at: new Date().toISOString() }));

    const patchRes = await requestApp('PATCH', `/api/v1/admin/security-alerts/${ALERT_ID}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'acknowledged' },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.securityAlert.status, 'acknowledged');
  });

  it('aggregates platform overview with graceful downstream fallback', async () => {
    mock.method(redis, 'get', async () => null);
    mock.method(redis, 'set', async () => 'OK');
    mock.method(ModerationAction, 'countAll', async () => 2);
    mock.method(SecurityAlert, 'countAll', async () => 1);
    mock.method(AuditLog, 'countAll', async () => 42);
    mock.method(serviceClient, 'requestService', async () => {
      throw new Error('Downstream offline');
    });

    const res = await requestApp('GET', '/api/v1/admin/overview', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.activeModerations, 2);
    assert.equal(res.body.openSecurityAlerts, 1);
    assert.equal(res.body.totalAuditLogs, 42);
    assert.equal(res.body.totalUsers, null);
  });
});
