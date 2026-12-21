// server/test/store.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { DB_FILENAME, ROOM_TTL_MS, createRoomStore, pruneExpiredRooms } = require('../src/store');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mm-store-test-'));
}

test('store creates app.db and returns empty map when no rooms exist', () => {
  const dir = makeTempDir();
  const store = createRoomStore({ dataDir: dir });
  try {
    const loaded = store.load();
    assert.equal(loaded.size, 0);
    assert.equal(fs.existsSync(path.join(dir, DB_FILENAME)), true);
  } finally {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('store persists rooms in SQLite across reopen', async () => {
  const dir = makeTempDir();
  const now = 1_700_000_000_000;
  const store = createRoomStore({ dataDir: dir, nowFn: () => now });
  const room = {
    id: 'room-1',
    name: 'Cafe',
    lat: 31.25,
    lng: 75.7,
    creatorId: 'guest-alice-1',
    createdAt: now,
    expiresAt: now + ROOM_TTL_MS,
  };
  try {
    const rooms = new Map([['room-1', room]]);
    store.scheduleSave(rooms);
    await store.flush(rooms);
  } finally {
    store.close();
  }

  const store2 = createRoomStore({ dataDir: dir, nowFn: () => now + 1000 });
  try {
    const reloaded = store2.load();
    assert.equal(reloaded.size, 1);
    assert.deepEqual(reloaded.get('room-1'), room);

    store2.deleteRoom('room-1');
    assert.equal(store2.load().size, 0);
  } finally {
    store2.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('store migrates legacy rooms.json, prunes expired entries, and renames backup', () => {
  const dir = makeTempDir();
  const now = 1_700_000_000_000;
  const fresh = { id: 'fresh', name: 'Fresh', lat: 31.25, lng: 75.7, creatorId: 'guest-alice-1', createdAt: now - 1000 };
  const expired = { id: 'expired', name: 'Old', lat: 31.25, lng: 75.7, creatorId: 'guest-alice-1', createdAt: now - ROOM_TTL_MS - 1 };

  assert.equal(pruneExpiredRooms(new Map([['fresh', fresh], ['expired', expired]]), now, ROOM_TTL_MS), 1);

  fs.writeFileSync(
    path.join(dir, 'rooms.json'),
    JSON.stringify({ version: 1, rooms: [fresh, expired, { bad: true }] }),
    'utf8'
  );

  const store = createRoomStore({ dataDir: dir, nowFn: () => now });
  try {
    const reloaded = store.load();
    assert.equal(reloaded.size, 1);
    assert.equal(reloaded.has('fresh'), true);
    assert.equal(reloaded.has('expired'), false);
    assert.equal(fs.existsSync(path.join(dir, 'rooms.json')), false);
    assert.equal(fs.existsSync(path.join(dir, 'rooms.json.migrated')), true);

    reloaded.set('sync-room', {
      id: 'sync-room',
      name: 'Sync',
      lat: 28.6,
      lng: 77.2,
      creatorId: 'guest-bob-1',
      createdAt: now,
    });
    store.flushSync(reloaded);
    const afterSync = store.load();
    assert.equal(afterSync.has('sync-room'), true);
  } finally {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('store handles corrupt legacy rooms.json gracefully without throwing', () => {
  const dir = makeTempDir();
  fs.writeFileSync(path.join(dir, 'rooms.json'), '{not valid json', 'utf8');
  const store = createRoomStore({ dataDir: dir });
  try {
    const loaded = store.load();
    assert.equal(loaded.size, 0);
  } finally {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('store pruneExpired removes expired rows directly from SQLite', () => {
  const dir = makeTempDir();
  let now = 1_700_000_000_000;
  const store = createRoomStore({ dataDir: dir, ttlMs: 1000, nowFn: () => now });
  try {
    store.saveRoom({
      id: 'short-lived',
      name: 'Temp',
      lat: 10,
      lng: 20,
      creatorId: 'user-1',
      createdAt: now,
      expiresAt: now + 1000,
    });
    assert.equal(store.load().size, 1);
    now += 2000;
    const pruned = store.pruneExpired();
    assert.equal(pruned, 1);
    assert.equal(store.load().size, 0);
  } finally {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
