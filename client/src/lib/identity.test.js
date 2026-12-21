// client/src/lib/identity.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IDENTITY_STORAGE_KEY,
  DEFAULT_AVATAR_EMOJI,
  generateGuestId,
  isValidGuestId,
  loadIdentity,
  saveIdentity,
  getOrCreateIdentity,
} from './identity.js';

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test('generateGuestId returns valid format', () => {
  const id = generateGuestId();
  assert.equal(isValidGuestId(id), true);
  assert.equal(isValidGuestId('short'), false);
  assert.equal(isValidGuestId('bad id with spaces'), false);
});

test('getOrCreateIdentity persists and preserves guestId across updates', () => {
  const storage = makeStorage();
  const created = getOrCreateIdentity(storage);
  assert.equal(isValidGuestId(created.guestId), true);
  assert.equal(created.emoji, DEFAULT_AVATAR_EMOJI);

  const updated = getOrCreateIdentity(storage, { name: 'Akash', emoji: '🚀' });
  assert.equal(updated.guestId, created.guestId);
  assert.equal(updated.name, 'Akash');
  assert.equal(updated.emoji, '🚀');

  const reloaded = loadIdentity(storage);
  assert.deepEqual(reloaded, updated);
});

test('loadIdentity handles missing and corrupt storage safely', () => {
  assert.equal(loadIdentity(makeStorage()), null);
  assert.equal(loadIdentity(makeStorage({ [IDENTITY_STORAGE_KEY]: '{broken' })), null);
  assert.equal(
    loadIdentity(makeStorage({ [IDENTITY_STORAGE_KEY]: JSON.stringify({ guestId: 'bad!' }) })),
    null
  );
});

test('saveIdentity caps name length and defaults emoji', () => {
  const storage = makeStorage();
  const saved = saveIdentity(storage, {
    guestId: 'guest-valid-1234',
    name: `  ${'X'.repeat(40)}  `,
    emoji: '',
  });
  assert.equal(saved.guestId, 'guest-valid-1234');
  assert.equal(saved.name.length, 20);
  assert.equal(saved.emoji, DEFAULT_AVATAR_EMOJI);
});
