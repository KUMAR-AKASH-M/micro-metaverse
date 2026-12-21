// server/test/store.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { ROOM_TTL_MS, createRoomStore, pruneExpiredRooms } = require('../src/store');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mm-store-test-'));
}

test('store returns empty map when rooms.json does not exist', () => {
  const dir = makeTempDir();
  try {
    const store = createRoomStore({ dataDir: dir });
    const loaded = store.load();
    assert.equal(loaded.size, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('store persists rooms atomically and leaves no temp files', async () => {
  const dir = makeTempDir();
  try {
    const now = 1_700_000_000_000;
    const store = createRoomStore({ dataDir: dir, debounceMs: 20, nowFn: () => now });
    const rooms = new Map([
      ['room-1', { id: 'room-1', name: 'Cafe', lat: 31.25, lng: 75.7, creatorId: 'guest-alice-1', createdAt: now }],
    ]);

    store.scheduleSave(rooms);
    await store.flush(rooms);

    const files = fs.readdirSync(dir);
    assert.deepEqual(files, ['rooms.json']);

    const store2 = createRoomStore({ dataDir: dir, nowFn: () => now + 1000 });
    const reloaded = store2.load();
    assert.equal(reloaded.size, 1);
    assert.deepEqual(reloaded.get('room-1'), rooms.get('room-1'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('store prunes rooms older than 7-day TTL on load and save', async () => {
  const dir = makeTempDir();
  try {
    const now = 1_700_000_000_000;
    const store = createRoomStore({ dataDir: dir, debounceMs: 10, nowFn: () => now });
    const rooms = new Map([
      ['fresh', { id: 'fresh', name: 'Fresh', lat: 31.25, lng: 75.7, creatorId: 'guest-alice-1', createdAt: now - 1000 }],
      ['expired', { id: 'expired', name: 'Old', lat: 31.25, lng: 75.7, creatorId: 'guest-alice-1', createdAt: now - ROOM_TTL_MS - 1 }],
    ]);

    const removed = pruneExpiredRooms(new Map(rooms), now, ROOM_TTL_MS);
    assert.equal(removed, 1);

    // Seed file directly with both fresh and expired entries to verify load-time pruning.
    fs.writeFileSync(
      path.join(dir, 'rooms.json'),
      JSON.stringify({ version: 1, rooms: Array.from(rooms.values()) }),
      'utf8'
    );

    const reloaded = store.load();
    assert.equal(reloaded.size, 1);
    assert.equal(reloaded.has('fresh'), true);
    assert.equal(reloaded.has('expired'), false);

    // Verify flushSync also persists cleanly.
    reloaded.set('sync-room', { id: 'sync-room', name: 'Sync', lat: 28.6, lng: 77.2, creatorId: 'guest-bob-1', createdAt: now });
    store.scheduleSave(reloaded);
    store.flushSync(reloaded);
    const afterSync = store.load();
    assert.equal(afterSync.has('sync-room'), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('store handles corrupt JSON gracefully without throwing', () => {
  const dir = makeTempDir();
  try {
    fs.writeFileSync(path.join(dir, 'rooms.json'), '{not valid json', 'utf8');
    const store = createRoomStore({ dataDir: dir });
    const loaded = store.load();
    assert.equal(loaded.size, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('store debounces rapid saves into a single disk write', async () => {
  const dir = makeTempDir();
  try {
    const now = 1_700_000_000_000;
    const store = createRoomStore({ dataDir: dir, debounceMs: 40, nowFn: () => now });
    const rooms = new Map();
    rooms.set('r1', { id: 'r1', name: 'One', lat: 10, lng: 20, creatorId: 'guest-alice-1', createdAt: now });
    store.scheduleSave(rooms);
    rooms.set('r2', { id: 'r2', name: 'Two', lat: 11, lng: 21, creatorId: 'guest-alice-1', createdAt: now });
    store.scheduleSave(rooms);

    await new Promise((r) => setTimeout(r, 90));
    const reloaded = store.load();
    assert.equal(reloaded.size, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
