// server/test/auth.test.js
// Tests for Google Sign-In verification, app tokens, SQLite user store,
// legacy user schema migration, auth HTTP endpoints, and rate limiting.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const { openDatabase } = require('../src/db');
const {
  verifyGoogleIdToken,
  signToken,
  verifyToken,
  createUserStore,
  validateProfileUpdatePayload,
} = require('../src/auth');
const { createMetaverseServer } = require('../src/server');
const { createLogger } = require('../src/logger');

const silentLogger = createLogger('silent');
const TEST_GOOGLE_CLIENT_ID = 'test-client-123.apps.googleusercontent.com';
const TEST_SECRET = 'test-auth-secret-0123456789abcdef';

function mockTokenInfoResponse(claims, status = 200) {
  return async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => claims,
  });
}

async function startServer(opts = {}) {
  const instance = createMetaverseServer({
    allowedOrigins: ['*'],
    authSecret: TEST_SECRET,
    googleClientId: TEST_GOOGLE_CLIENT_ID,
    logger: silentLogger,
    ...opts,
  });
  await new Promise((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
  const { port } = instance.server.address();
  return {
    ...instance,
    url: `http://127.0.0.1:${port}`,
    async stop() {
      instance.closeCleanup();
      await new Promise((resolve) => instance.io.close(resolve));
      if (instance.server.listening) {
        await new Promise((resolve) => instance.server.close(resolve));
      }
    },
  };
}

test('signToken and verifyToken handle valid, tampered, and expired tokens', () => {
  const now = 1_700_000_000_000;
  const token = signToken('user-abc', TEST_SECRET, { nowMs: now, ttlSeconds: 60 });

  const ok = verifyToken(token, TEST_SECRET, { nowMs: now + 30_000 });
  assert.equal(ok.ok, true);
  assert.equal(ok.userId, 'user-abc');

  const wrongSecret = verifyToken(token, 'other-secret', { nowMs: now });
  assert.equal(wrongSecret.ok, false);

  const tampered = `${token}x`;
  assert.equal(verifyToken(tampered, TEST_SECRET, { nowMs: now }).ok, false);

  const expired = verifyToken(token, TEST_SECRET, { nowMs: now + 61_000 });
  assert.equal(expired.ok, false);
  assert.equal(expired.error, 'Token expired');
});

test('verifyGoogleIdToken validates aud, iss, exp, email_verified, and claims', async () => {
  const now = 1_700_000_000_000;
  const futureExp = String(Math.floor(now / 1000) + 3600);
  const validClaims = {
    sub: 'google-sub-1',
    aud: TEST_GOOGLE_CLIENT_ID,
    iss: 'https://accounts.google.com',
    exp: futureExp,
    email: 'Alice@Example.com',
    email_verified: 'true',
    name: 'Alice Example',
    picture: 'https://lh3.googleusercontent.com/avatar.png',
  };

  const ok = await verifyGoogleIdToken('valid-token', {
    clientId: TEST_GOOGLE_CLIENT_ID,
    fetchFn: mockTokenInfoResponse(validClaims),
    nowMs: now,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.profile.sub, 'google-sub-1');
  assert.equal(ok.profile.email, 'alice@example.com');
  assert.equal(ok.profile.name, 'Alice Example');

  const badAud = await verifyGoogleIdToken('tok', {
    clientId: TEST_GOOGLE_CLIENT_ID,
    fetchFn: mockTokenInfoResponse({ ...validClaims, aud: 'other-client' }),
    nowMs: now,
  });
  assert.equal(badAud.ok, false);
  assert.equal(badAud.status, 401);

  const badIss = await verifyGoogleIdToken('tok', {
    clientId: TEST_GOOGLE_CLIENT_ID,
    fetchFn: mockTokenInfoResponse({ ...validClaims, iss: 'https://evil.example' }),
    nowMs: now,
  });
  assert.equal(badIss.ok, false);

  const expired = await verifyGoogleIdToken('tok', {
    clientId: TEST_GOOGLE_CLIENT_ID,
    fetchFn: mockTokenInfoResponse({ ...validClaims, exp: String(Math.floor(now / 1000) - 10) }),
    nowMs: now,
  });
  assert.equal(expired.ok, false);

  const unverified = await verifyGoogleIdToken('tok', {
    clientId: TEST_GOOGLE_CLIENT_ID,
    fetchFn: mockTokenInfoResponse({ ...validClaims, email_verified: 'false' }),
    nowMs: now,
  });
  assert.equal(unverified.ok, false);

  const unconfigured = await verifyGoogleIdToken('tok', { clientId: '' });
  assert.equal(unconfigured.ok, false);
  assert.equal(unconfigured.status, 503);
});

test('openDatabase migrates legacy password users table to Google-only schema', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-migrate-users-'));
  const dbPath = path.join(dir, 'app.db');
  const legacyDb = new DatabaseSync(dbPath);
  legacyDb.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      name TEXT NOT NULL,
      emoji TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    INSERT INTO users (id, email, password_hash, salt, name, emoji, created_at)
    VALUES ('u1', 'old@example.com', 'hash', 'salt', 'Old User', '🚀', 12345);
  `);
  legacyDb.close();

  const { db } = openDatabase({ dataDir: dir });
  try {
    const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
    assert.equal(cols.includes('google_sub'), true);
    assert.equal(cols.includes('picture'), true);
    assert.equal(cols.includes('password_hash'), false);

    const store = createUserStore(db);
    const linked = store.upsertGoogleUser({
      sub: 'g-sub-old',
      email: 'old@example.com',
      name: 'Google Name',
      picture: 'https://example.com/p.png',
    });
    assert.equal(linked.id, 'u1');
    assert.equal(linked.google_sub, 'g-sub-old');
    assert.equal(linked.name, 'Old User'); // preserves existing name
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validateProfileUpdatePayload checks name and emoji fields', () => {
  assert.equal(validateProfileUpdatePayload({}).ok, false);
  assert.equal(validateProfileUpdatePayload({ name: '   ' }).ok, false);
  assert.equal(validateProfileUpdatePayload({ name: 'x'.repeat(21) }).ok, false);
  assert.deepEqual(validateProfileUpdatePayload({ name: ' Alice ', emoji: ' 🚀 ' }), {
    ok: true,
    value: { name: 'Alice', emoji: '🚀' },
  });
});

test('HTTP POST /api/auth/google, GET/PATCH /api/auth/me, and password endpoints removed', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-auth-http-'));
  const now = 1_700_000_000_000;
  const googleFetch = mockTokenInfoResponse({
    sub: 'sub-alice-001',
    aud: TEST_GOOGLE_CLIENT_ID,
    iss: 'accounts.google.com',
    exp: String(Math.floor(now / 1000) + 3600),
    email: 'alice@example.com',
    email_verified: true,
    name: 'Alice',
    picture: 'https://lh3.googleusercontent.com/alice.png',
  });

  const srv = await startServer({ dataDir: dir, googleFetch, nowFn: () => now });
  try {
    // Email/password routes must not exist.
    const regRes = await fetch(`${srv.url}/api/auth/register`, { method: 'POST' });
    assert.equal(regRes.status, 404);
    const loginRes = await fetch(`${srv.url}/api/auth/login`, { method: 'POST' });
    assert.equal(loginRes.status, 404);

    // Missing credential -> 400.
    const badRes = await fetch(`${srv.url}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(badRes.status, 400);

    // Valid Google sign-in -> issues app token + user.
    const authRes = await fetch(`${srv.url}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'fake-google-id-token' }),
    });
    assert.equal(authRes.status, 200);
    const authData = await authRes.json();
    assert.equal(typeof authData.token, 'string');
    assert.equal(authData.user.email, 'alice@example.com');
    assert.equal(authData.user.name, 'Alice');

    // GET /api/auth/me requires valid bearer token.
    const unauthMe = await fetch(`${srv.url}/api/auth/me`);
    assert.equal(unauthMe.status, 401);

    const meRes = await fetch(`${srv.url}/api/auth/me`, {
      headers: { Authorization: `Bearer ${authData.token}` },
    });
    assert.equal(meRes.status, 200);
    const meData = await meRes.json();
    assert.equal(meData.user.id, authData.user.id);

    // PATCH /api/auth/me updates name/emoji and persists on re-login.
    const patchRes = await fetch(`${srv.url}/api/auth/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authData.token}`,
      },
      body: JSON.stringify({ name: 'Alice Updated', emoji: '🚀' }),
    });
    assert.equal(patchRes.status, 200);
    const patchData = await patchRes.json();
    assert.equal(patchData.user.name, 'Alice Updated');
    assert.equal(patchData.user.emoji, '🚀');

    const reloginRes = await fetch(`${srv.url}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'fake-google-id-token' }),
    });
    const reloginData = await reloginRes.json();
    assert.equal(reloginData.user.id, authData.user.id);
    assert.equal(reloginData.user.name, 'Alice Updated');
    assert.equal(reloginData.user.emoji, '🚀');
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('POST /api/auth/google returns 503 when GOOGLE_CLIENT_ID is unset and rate limits requests', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-auth-rl-'));
  const srv = await startServer({
    dataDir: dir,
    googleClientId: '',
    authRateLimitMax: 2,
    authRateLimitWindowMs: 60_000,
  });
  try {
    const r1 = await fetch(`${srv.url}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'tok' }),
    });
    assert.equal(r1.status, 503);

    const r2 = await fetch(`${srv.url}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'tok' }),
    });
    assert.equal(r2.status, 503);

    const r3 = await fetch(`${srv.url}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'tok' }),
    });
    assert.equal(r3.status, 429);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
