// client/src/lib/auth.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTH_TOKEN_STORAGE_KEY,
  loadAuthToken,
  saveAuthToken,
  clearAuthToken,
} from './auth.js';

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('auth token save, load, and clear work cleanly', () => {
  const storage = makeStorage();
  assert.equal(loadAuthToken(storage), '');
  saveAuthToken(storage, '  tok-123  ');
  assert.equal(storage.getItem(AUTH_TOKEN_STORAGE_KEY), 'tok-123');
  assert.equal(loadAuthToken(storage), 'tok-123');
  clearAuthToken(storage);
  assert.equal(loadAuthToken(storage), '');
});

test('saveAuthToken with empty string clears storage', () => {
  const storage = makeStorage({ [AUTH_TOKEN_STORAGE_KEY]: 'existing' });
  saveAuthToken(storage, '   ');
  assert.equal(loadAuthToken(storage), '');
});
