// server/src/auth.js
// Google Sign-In authentication using built-in node:crypto and Google tokeninfo:
// - Verifies Google ID token (aud, iss, exp, email_verified)
// - Upserts user by google_sub / email in SQLite
// - Issues HMAC-SHA256 signed app tokens with 30-day expiry
// - Per-IP HTTP rate limiting for auth endpoints

const crypto = require('crypto');
const { DEFAULT_EMOJI, MAX_NAME_LEN, MAX_EMOJI_LEN, cleanText } = require('./helpers');

const TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const MAX_GOOGLE_CREDENTIAL_LEN = 8192;
const GOOGLE_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const VALID_GOOGLE_ISSUERS = new Set([
  'accounts.google.com',
  'https://accounts.google.com',
]);

function resolveAuthSecret(explicitSecret, logger = null) {
  const fromArg = typeof explicitSecret === 'string' ? explicitSecret.trim() : '';
  if (fromArg) return fromArg;

  const fromEnv = typeof process.env.AUTH_SECRET === 'string' ? process.env.AUTH_SECRET.trim() : '';
  if (fromEnv) return fromEnv;

  const generated = crypto.randomBytes(32).toString('hex');
  logger?.warn('auth_secret_generated_ephemeral', {
    message: 'AUTH_SECRET env var is not set; generated an ephemeral dev secret. Sessions will invalidate on server restart.',
  });
  return generated;
}

function resolveGoogleClientId(explicitClientId, logger = null) {
  const fromArg = typeof explicitClientId === 'string' ? explicitClientId.trim() : '';
  if (fromArg) return fromArg;

  const fromEnv = typeof process.env.GOOGLE_CLIENT_ID === 'string' ? process.env.GOOGLE_CLIENT_ID.trim() : '';
  if (fromEnv) return fromEnv;

  logger?.warn('google_client_id_unset', {
    message: 'GOOGLE_CLIENT_ID env var is not set; Google sign-in endpoint will return 503. Guest mode remains enabled.',
  });
  return '';
}

function normalizeEmail(email) {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

function sanitizePictureUrl(url) {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 512) return null;
  if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://')) return null;
  return trimmed;
}

function validateGoogleCredentialPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body' };
  }
  if (typeof body.credential !== 'string') {
    return { ok: false, error: 'Google credential is required' };
  }
  const credential = body.credential.trim();
  if (!credential || credential.length > MAX_GOOGLE_CREDENTIAL_LEN) {
    return { ok: false, error: 'Invalid Google credential' };
  }
  return { ok: true, value: { credential } };
}

async function verifyGoogleIdToken(
  credential,
  {
    clientId,
    fetchFn = globalThis.fetch,
    nowMs = Date.now(),
  } = {}
) {
  if (!clientId || typeof clientId !== 'string') {
    return { ok: false, status: 503, error: 'Google sign-in is not configured on the server' };
  }
  if (typeof fetchFn !== 'function') {
    return { ok: false, status: 500, error: 'Fetch is not available to verify Google tokens' };
  }

  let res;
  try {
    const url = `${GOOGLE_TOKENINFO_URL}?id_token=${encodeURIComponent(credential)}`;
    res = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
        ? AbortSignal.timeout(8000)
        : undefined,
    });
  } catch {
    return { ok: false, status: 502, error: 'Could not reach Google token verification service' };
  }

  if (!res || !res.ok) {
    return { ok: false, status: 401, error: 'Invalid Google ID token' };
  }

  let info;
  try {
    info = await res.json();
  } catch {
    return { ok: false, status: 401, error: 'Invalid Google token verification response' };
  }

  if (!info || typeof info !== 'object') {
    return { ok: false, status: 401, error: 'Invalid Google token verification response' };
  }

  if (info.aud !== clientId) {
    return { ok: false, status: 401, error: 'Google token audience mismatch' };
  }

  if (!VALID_GOOGLE_ISSUERS.has(info.iss)) {
    return { ok: false, status: 401, error: 'Invalid Google token issuer' };
  }

  const expSeconds = Number(info.exp);
  const nowSeconds = Math.floor(nowMs / 1000);
  if (!Number.isFinite(expSeconds) || expSeconds <= nowSeconds) {
    return { ok: false, status: 401, error: 'Google token has expired' };
  }

  const emailVerified = info.email_verified === true || info.email_verified === 'true';
  if (!emailVerified) {
    return { ok: false, status: 401, error: 'Google email address is not verified' };
  }

  const sub = typeof info.sub === 'string' ? info.sub.trim() : '';
  const email = normalizeEmail(info.email);
  if (!sub || !email) {
    return { ok: false, status: 401, error: 'Google token is missing required identity claims' };
  }

  const fallbackName = email.split('@')[0].slice(0, MAX_NAME_LEN) || 'Explorer';
  const name = cleanText(info.name || info.given_name, MAX_NAME_LEN) || fallbackName;
  const picture = sanitizePictureUrl(info.picture);

  return {
    ok: true,
    profile: { sub, email, name, picture },
  };
}

function base64UrlEncode(value) {
  return Buffer.from(value).toString('base64url');
}

function base64UrlDecode(value) {
  return Buffer.from(value, 'base64url').toString('utf8');
}

function signHmac(data, secret) {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

function signToken(userId, secret, { nowMs = Date.now(), ttlSeconds = TOKEN_TTL_SECONDS } = {}) {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + ttlSeconds;
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(JSON.stringify({ sub: userId, iat, exp }));
  const signingInput = `${header}.${payload}`;
  const sig = signHmac(signingInput, secret);
  return `${signingInput}.${sig}`;
}

function verifyToken(token, secret, { nowMs = Date.now() } = {}) {
  if (typeof token !== 'string' || !token) {
    return { ok: false, error: 'Missing token' };
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, error: 'Malformed token' };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) {
    return { ok: false, error: 'Malformed token' };
  }

  let header;
  try {
    header = JSON.parse(base64UrlDecode(headerB64));
  } catch {
    return { ok: false, error: 'Invalid token header' };
  }
  if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') {
    return { ok: false, error: 'Unsupported token algorithm' };
  }

  const expectedSig = signHmac(`${headerB64}.${payloadB64}`, secret);
  const actualBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return { ok: false, error: 'Invalid token signature' };
  }

  let payload;
  try {
    payload = JSON.parse(base64UrlDecode(payloadB64));
  } catch {
    return { ok: false, error: 'Invalid token payload' };
  }
  if (!payload || typeof payload.sub !== 'string' || !payload.sub) {
    return { ok: false, error: 'Invalid token subject' };
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return { ok: false, error: 'Invalid token expiry' };
  }
  if (Math.floor(nowMs / 1000) >= payload.exp) {
    return { ok: false, error: 'Token expired' };
  }

  return { ok: true, userId: payload.sub, payload };
}

function extractBearerToken(authHeader) {
  if (typeof authHeader !== 'string') return '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : '';
}

function toPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    emoji: row.emoji,
    picture: row.picture || null,
    createdAt: row.created_at,
  };
}

function createUserStore(db, { nowFn = () => Date.now() } = {}) {
  const insertGoogleStmt = db.prepare(`
    INSERT INTO users (id, google_sub, email, name, emoji, picture, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const findByGoogleSubStmt = db.prepare(`
    SELECT id, google_sub, email, name, emoji, picture, created_at
    FROM users
    WHERE google_sub = ?
  `);
  const findByEmailStmt = db.prepare(`
    SELECT id, google_sub, email, name, emoji, picture, created_at
    FROM users
    WHERE email = ?
  `);
  const findByIdStmt = db.prepare(`
    SELECT id, google_sub, email, name, emoji, picture, created_at
    FROM users
    WHERE id = ?
  `);
  const linkGoogleStmt = db.prepare(`
    UPDATE users
    SET google_sub = ?, email = ?, picture = ?
    WHERE id = ?
  `);
  const updateProfileStmt = db.prepare(`
    UPDATE users
    SET name = ?, emoji = ?
    WHERE id = ?
  `);

  function findByGoogleSub(sub) {
    if (typeof sub !== 'string' || !sub.trim()) return null;
    return findByGoogleSubStmt.get(sub.trim()) || null;
  }

  function findByEmail(email) {
    const normalized = normalizeEmail(email);
    if (!normalized) return null;
    return findByEmailStmt.get(normalized) || null;
  }

  function findById(id) {
    if (typeof id !== 'string' || !id) return null;
    return findByIdStmt.get(id) || null;
  }

  function upsertGoogleUser({ sub, email, name, picture = null, emoji = DEFAULT_EMOJI }) {
    const normalizedEmail = normalizeEmail(email);
    const cleanSub = typeof sub === 'string' ? sub.trim() : '';
    const existing = findByGoogleSub(cleanSub) || findByEmail(normalizedEmail);
    const nextPicture = sanitizePictureUrl(picture);

    if (existing) {
      linkGoogleStmt.run(
        cleanSub || existing.google_sub,
        normalizedEmail || existing.email,
        nextPicture !== null ? nextPicture : existing.picture,
        existing.id
      );
      return findById(existing.id);
    }

    const id = crypto.randomUUID();
    const fallbackName = normalizedEmail.split('@')[0].slice(0, MAX_NAME_LEN) || 'Explorer';
    const cleanName = cleanText(name, MAX_NAME_LEN) || fallbackName;
    const cleanEmoji = cleanText(emoji, MAX_EMOJI_LEN) || DEFAULT_EMOJI;
    const createdAt = nowFn();

    insertGoogleStmt.run(id, cleanSub, normalizedEmail, cleanName, cleanEmoji, nextPicture, createdAt);
    return findById(id);
  }

  function updateProfile(id, { name, emoji }) {
    const existing = findById(id);
    if (!existing) return null;
    const nextName = name !== undefined ? name : existing.name;
    const nextEmoji = emoji !== undefined ? emoji : existing.emoji;
    updateProfileStmt.run(nextName, nextEmoji, id);
    return findById(id);
  }

  return {
    findByGoogleSub,
    findByEmail,
    findById,
    upsertGoogleUser,
    updateProfile,
  };
}

function createHttpRateLimiter({
  windowMs = 60 * 1000,
  maxRequests = 20,
  maxKeys = 10_000,
  nowFn = () => Date.now(),
} = {}) {
  const buckets = new Map(); // key -> { count, resetAt }

  function check(key) {
    const now = nowFn();
    let bucket = buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      if (buckets.size >= maxKeys) {
        for (const [k, v] of buckets.entries()) {
          if (now >= v.resetAt) buckets.delete(k);
        }
        if (buckets.size >= maxKeys) {
          const oldest = buckets.keys().next().value;
          if (oldest !== undefined) buckets.delete(oldest);
        }
      }
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    return {
      allowed: bucket.count <= maxRequests,
      remaining: Math.max(0, maxRequests - bucket.count),
      retryAfterSec,
    };
  }

  return function rateLimitMiddleware(req, res, next) {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = check(ip);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
      return;
    }
    next();
  };
}

function validateProfileUpdatePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body' };
  }
  const updates = {};
  if (body.name !== undefined) {
    if (typeof body.name !== 'string') {
      return { ok: false, error: 'Display name must be a string' };
    }
    const trimmed = body.name.trim();
    if (!trimmed) {
      return { ok: false, error: 'Display name cannot be empty' };
    }
    if (trimmed.length > MAX_NAME_LEN) {
      return { ok: false, error: `Display name must be at most ${MAX_NAME_LEN} characters` };
    }
    updates.name = trimmed;
  }
  if (body.emoji !== undefined) {
    if (typeof body.emoji !== 'string') {
      return { ok: false, error: 'Emoji must be a string' };
    }
    const trimmed = body.emoji.trim();
    if (!trimmed || trimmed.length > MAX_EMOJI_LEN) {
      return { ok: false, error: 'Invalid emoji' };
    }
    updates.emoji = trimmed;
  }
  if (updates.name === undefined && updates.emoji === undefined) {
    return { ok: false, error: 'Provide name or emoji to update' };
  }
  return { ok: true, value: updates };
}

module.exports = {
  TOKEN_TTL_SECONDS,
  MAX_GOOGLE_CREDENTIAL_LEN,
  GOOGLE_TOKENINFO_URL,
  resolveAuthSecret,
  resolveGoogleClientId,
  normalizeEmail,
  sanitizePictureUrl,
  validateGoogleCredentialPayload,
  verifyGoogleIdToken,
  signToken,
  verifyToken,
  extractBearerToken,
  toPublicUser,
  createUserStore,
  createHttpRateLimiter,
  validateProfileUpdatePayload,
};
