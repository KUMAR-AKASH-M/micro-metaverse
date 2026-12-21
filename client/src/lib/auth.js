// client/src/lib/auth.js
// Client auth token storage and Google Sign-In / profile API helpers.

export const AUTH_TOKEN_STORAGE_KEY = 'mm_auth_token';

export function loadAuthToken(storage) {
  try {
    const token = storage?.getItem(AUTH_TOKEN_STORAGE_KEY);
    return typeof token === 'string' && token.trim() ? token.trim() : '';
  } catch {
    return '';
  }
}

export function saveAuthToken(storage, token) {
  const clean = typeof token === 'string' ? token.trim() : '';
  try {
    if (clean) {
      storage?.setItem(AUTH_TOKEN_STORAGE_KEY, clean);
    } else {
      storage?.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Storage unavailable (private browsing/quota)
  }
  return clean;
}

export function clearAuthToken(storage) {
  try {
    storage?.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function buildApiUrl(serverUrl, apiPath) {
  if (!serverUrl) {
    throw new Error('Server URL is not configured (set VITE_SERVER_URL).');
  }
  return `${serverUrl.replace(/\/+$/, '')}${apiPath}`;
}

async function requestJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function loginWithGoogle(serverUrl, credential) {
  return requestJson(buildApiUrl(serverUrl, '/api/auth/google'), {
    method: 'POST',
    body: JSON.stringify({ credential }),
  });
}

export async function fetchMe(serverUrl, token) {
  return requestJson(buildApiUrl(serverUrl, '/api/auth/me'), {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function updateProfile(serverUrl, token, updates) {
  return requestJson(buildApiUrl(serverUrl, '/api/auth/me'), {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(updates),
  });
}
