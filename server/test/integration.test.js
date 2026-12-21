// server/test/integration.test.js
// End-to-end Socket.IO and HTTP smoke tests for persistence, guest ownership,
// delta sync, spatial interest, health/metrics, and security headers.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createMetaverseServer } = require('../src/server');
const { createLogger } = require('../src/logger');

let ioClient;
try {
  // Reuse the client workspace's socket.io-client without duplicating deps.
  ioClient = require(path.resolve(__dirname, '../../client/node_modules/socket.io-client'));
} catch {
  ioClient = null;
}

const silentLogger = createLogger('silent');

async function startServer(opts = {}) {
  const instance = createMetaverseServer({
    allowedOrigins: ['*'],
    saveDebounceMs: 15,
    logger: silentLogger,
    ...opts,
  });
  await new Promise((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
  const { port } = instance.server.address();
  const url = `http://127.0.0.1:${port}`;
  return {
    ...instance,
    url,
    async stop() {
      instance.closeCleanup();
      await new Promise((resolve) => instance.io.close(resolve));
      if (instance.server.listening) {
        await new Promise((resolve) => instance.server.close(resolve));
      }
    },
  };
}

function connectClient(url) {
  return new Promise((resolve, reject) => {
    const client = ioClient(url, { transports: ['websocket'], forceNew: true });
    const timer = setTimeout(() => reject(new Error('Timed out connecting')), 3000);
    client.once('connect', () => {
      clearTimeout(timer);
      resolve(client);
    });
    client.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Ack timeout for ${event}`)), 3000);
    socket.emit(event, payload, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

function waitForEvent(socket, event, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

test('HTTP /health, /metrics, and security headers', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-http-test-'));
  const srv = await startServer({ dataDir: dir });
  try {
    const healthRes = await fetch(`${srv.url}/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(healthRes.headers.get('x-powered-by'), null);
    assert.equal(healthRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(typeof health.uptime, 'number');
    assert.equal(health.players, 0);
    assert.equal(health.rooms, 0);
    assert.equal(typeof health.memory?.rss, 'number');
    assert.equal(typeof health.memory?.heapUsed, 'number');
    assert.equal(typeof health.memory?.heapTotal, 'number');

    const metricsRes = await fetch(`${srv.url}/metrics`);
    assert.equal(metricsRes.status, 200);
    const metrics = await metricsRes.json();
    assert.equal(typeof metrics.connectionsTotal, 'number');
    assert.equal(typeof metrics.messagesTotal, 'number');
    assert.equal(typeof metrics.roomsCreatedTotal, 'number');
    assert.equal(typeof metrics.roomsDeletedTotal, 'number');
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('guest ownership persists across reconnect and server restart', { skip: !ioClient }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-persist-test-'));
  const aliceGuestId = 'guest-alice-0001';
  const bobGuestId = 'guest-bob-0002';
  const clients = [];
  const openClient = async (url) => {
    const c = await connectClient(url);
    clients.push(c);
    return c;
  };

  let srv1 = await startServer({ dataDir: dir });
  let roomId;
  try {
    const alice1 = await openClient(srv1.url);
    const joinRes = await emitAck(alice1, 'join', {
      guestId: aliceGuestId,
      name: 'Alice',
      emoji: '🚀',
      lat: 31.2536,
      lng: 75.7036,
    });
    assert.equal(joinRes.ok, true);

    const createRes = await emitAck(alice1, 'createRoom', {
      name: 'Persist Hall',
      lat: 31.2536,
      lng: 75.7036,
    });
    assert.equal(createRes.ok, true);
    roomId = createRes.roomId;

    // Wait for debounced save and disconnect.
    await srv1.flushRooms();
    alice1.disconnect();
  } finally {
    await srv1.stop();
    srv1 = null;
  }

  // Restart a brand-new server instance pointing at the same DATA_DIR.
  const srv2 = await startServer({ dataDir: dir });
  try {
    assert.equal(srv2.rooms.has(roomId), true);
    assert.equal(srv2.rooms.get(roomId).creatorId, aliceGuestId);

    const bob = await openClient(srv2.url);
    const bobRoomsPromise = waitForEvent(bob, 'roomsUpdate');
    await emitAck(bob, 'join', {
      guestId: bobGuestId,
      name: 'Bob',
      emoji: '🧑‍💻',
      lat: 31.2536,
      lng: 75.7036,
    });
    const bobRooms = await bobRoomsPromise;
    assert.equal(bobRooms[roomId]?.name, 'Persist Hall');

    // Bob cannot delete Alice's room.
    const bobDelete = await emitAck(bob, 'deleteRoom', { roomId });
    assert.equal(bobDelete.ok, false);

    // Alice reconnects with a NEW socket ID but the same persistent guestId.
    const alice2 = await openClient(srv2.url);
    await emitAck(alice2, 'join', {
      guestId: aliceGuestId,
      name: 'Alice',
      emoji: '🚀',
      lat: 31.2536,
      lng: 75.7036,
    });
    const aliceDelete = await emitAck(alice2, 'deleteRoom', { roomId });
    assert.equal(aliceDelete.ok, true);
    assert.equal(srv2.rooms.has(roomId), false);

    await srv2.flushRooms();
    alice2.disconnect();
    bob.disconnect();
  } finally {
    clients.forEach((c) => c.disconnect());
    await srv2.stop();
  }

  // Restart once more to confirm deletion persisted.
  const srv3 = await startServer({ dataDir: dir });
  try {
    assert.equal(srv3.rooms.size, 0);
  } finally {
    await srv3.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('delta sync and 5km spatial interest filtering', { skip: !ioClient }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-delta-test-'));
  const srv = await startServer({ dataDir: dir });
  const clients = [];
  const openClient = async () => {
    const c = await connectClient(srv.url);
    clients.push(c);
    return c;
  };
  try {
    const alice = await openClient();
    const aliceInitStatePromise = waitForEvent(alice, 'stateUpdate');
    const aliceJoinAck = await emitAck(alice, 'join', {
      guestId: 'guest-alice-delta',
      name: 'Alice',
      emoji: '🚀',
      lat: 31.2536,
      lng: 75.7036,
    });
    assert.equal(aliceJoinAck.ok, true);
    const aliceInitState = await aliceInitStatePromise;
    assert.equal(Object.keys(aliceInitState).length, 1);
    assert.equal('guestId' in aliceInitState[alice.id], false);

    // Track whether Alice gets any unexpected full stateUpdate after initial join.
    let extraStateUpdates = 0;
    alice.on('stateUpdate', () => { extraStateUpdates += 1; });

    // Bob joins nearby -> Alice receives playerJoined delta (not stateUpdate).
    const bob = await openClient();
    const bobId = bob.id;
    const aliceSeesBobJoin = waitForEvent(alice, 'playerJoined');
    const bobInitStatePromise = waitForEvent(bob, 'stateUpdate');
    await emitAck(bob, 'join', {
      guestId: 'guest-bob-delta',
      name: 'Bob',
      emoji: '🧑‍💻',
      lat: 31.2540,
      lng: 75.7040,
    });
    const joinedEvent = await aliceSeesBobJoin;
    assert.equal(joinedEvent.id, bob.id);
    assert.equal(joinedEvent.player.name, 'Bob');
    assert.equal('guestId' in joinedEvent.player, false);

    const bobInitState = await bobInitStatePromise;
    assert.equal(Object.keys(bobInitState).length, 2);

    // Bob moves -> Alice receives single-player playerMoved delta.
    const aliceSeesBobMove = waitForEvent(alice, 'playerMoved');
    bob.emit('move', { lat: 31.2545, lng: 75.7045, bearing: 90, isMoving: true });
    const moveEvent = await aliceSeesBobMove;
    assert.equal(moveEvent.id, bob.id);
    assert.equal(moveEvent.lat, 31.2545);
    assert.equal(moveEvent.lng, 75.7045);
    assert.equal(moveEvent.bearing, 90);
    assert.equal(moveEvent.isMoving, true);
    assert.equal(extraStateUpdates, 0);

    // Charlie joins far away (~300 km south, New Delhi) -> Alice must NOT see Charlie.
    let aliceSawCharlie = false;
    const onUnexpectedJoin = (ev) => {
      if (ev.player?.name === 'Charlie') aliceSawCharlie = true;
    };
    alice.on('playerJoined', onUnexpectedJoin);

    const charlie = await openClient();
    const charlieInitStatePromise = waitForEvent(charlie, 'stateUpdate');
    await emitAck(charlie, 'join', {
      guestId: 'guest-charlie-delta',
      name: 'Charlie',
      emoji: '🎨',
      lat: 28.6139,
      lng: 77.2090,
    });
    const charlieInitState = await charlieInitStatePromise;
    assert.deepEqual(Object.keys(charlieInitState), [charlie.id]);
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(aliceSawCharlie, false);
    alice.off('playerJoined', onUnexpectedJoin);

    // Charlie teleports near Alice -> Alice gets playerJoined.
    const aliceSeesCharlieEnter = waitForEvent(alice, 'playerJoined');
    charlie.emit('move', { lat: 31.2537, lng: 75.7037, bearing: 0, isMoving: false });
    const charlieEntered = await aliceSeesCharlieEnter;
    assert.equal(charlieEntered.id, charlie.id);
    assert.equal(charlieEntered.player.name, 'Charlie');

    // Bob disconnects -> Alice receives playerLeft.
    const aliceSeesBobLeft = waitForEvent(alice, 'playerLeft');
    bob.disconnect();
    const leftEvent = await aliceSeesBobLeft;
    assert.equal(leftEvent.id, bobId);

    // Confirm metrics updated.
    const chatAck = await emitAck(alice, 'chatMessage', { text: 'hello nearby' });
    assert.equal(chatAck.ok, true);
    const metricsRes = await fetch(`${srv.url}/metrics`);
    const metrics = await metricsRes.json();
    assert.equal(metrics.connectionsTotal, 3);
    assert.equal(metrics.messagesTotal, 1);
    assert.ok(metrics.movesTotal >= 2);
    assert.equal(extraStateUpdates, 0);

    alice.disconnect();
    charlie.disconnect();
  } finally {
    clients.forEach((c) => c.disconnect());
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('authenticated socket join uses account id/name and rejects invalid token gracefully', { skip: !ioClient }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-auth-socket-'));
  const now = 1_700_000_000_000;
  const googleClientId = 'test-client.apps.googleusercontent.com';
  const srv = await startServer({
    dataDir: dir,
    authSecret: 'socket-test-secret',
    googleClientId,
    nowFn: () => now,
    googleFetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        sub: 'sub-socket-alice',
        aud: googleClientId,
        iss: 'https://accounts.google.com',
        exp: String(Math.floor(now / 1000) + 3600),
        email: 'alice@socket.test',
        email_verified: true,
        name: 'Alice Account',
      }),
    }),
  });
  const clients = [];
  const openClient = async () => {
    const c = await connectClient(srv.url);
    clients.push(c);
    return c;
  };
  try {
    const authRes = await fetch(`${srv.url}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'valid-cred' }),
    });
    const { token, user } = await authRes.json();

    // Invalid token gets graceful AUTH_INVALID ack error (server stays up).
    const badClient = await openClient();
    const badAck = await emitAck(badClient, 'join', {
      token: 'bad.token.value',
      lat: 31.2536,
      lng: 75.7036,
    });
    assert.equal(badAck.ok, false);
    assert.equal(badAck.code, 'AUTH_INVALID');

    // Valid token joins using account identity and owns created room by user.id.
    const alice = await openClient();
    const joinAck = await emitAck(alice, 'join', {
      token,
      name: 'Spoofed Name',
      emoji: '👻',
      lat: 31.2536,
      lng: 75.7036,
    });
    assert.equal(joinAck.ok, true);
    assert.equal(joinAck.isGuest, false);
    assert.equal(joinAck.userId, user.id);
    assert.equal(joinAck.ownerId, user.id);
    assert.equal(joinAck.name, 'Alice Account');

    const createAck = await emitAck(alice, 'createRoom', {
      name: 'Account Room',
      lat: 31.2536,
      lng: 75.7036,
    });
    assert.equal(createAck.ok, true);
    assert.equal(srv.rooms.get(createAck.roomId).creatorId, user.id);

    // PATCH /api/auth/me broadcasts live playerUpdated to the socket.
    const updatedPromise = waitForEvent(alice, 'playerUpdated');
    await fetch(`${srv.url}/api/auth/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: 'Alice Live', emoji: '🚀' }),
    });
    const updatedEv = await updatedPromise;
    assert.equal(updatedEv.player.name, 'Alice Live');
    assert.equal(updatedEv.player.emoji, '🚀');
  } finally {
    clients.forEach((c) => c.disconnect());
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('voiceSignal relays within 80m VOICE_RADIUS and rejects out-of-range peers', { skip: !ioClient }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-voice-test-'));
  const srv = await startServer({ dataDir: dir });
  const clients = [];
  const openClient = async () => {
    const c = await connectClient(srv.url);
    clients.push(c);
    return c;
  };
  try {
    const alice = await openClient();
    const bob = await openClient();
    const charlie = await openClient();

    await emitAck(alice, 'join', { guestId: 'guest-alice-voice', name: 'Alice', lat: 31.2536, lng: 75.7036 });
    // Bob ~30m north (inside 80m voice radius)
    await emitAck(bob, 'join', { guestId: 'guest-bob-voice', name: 'Bob', lat: 31.25385, lng: 75.7036 });
    // Charlie ~250m north (outside 80m voice radius)
    await emitAck(charlie, 'join', { guestId: 'guest-charlie-voice', name: 'Charlie', lat: 31.2558, lng: 75.7036 });

    // Voice state broadcast
    const aliceSeesBobVoice = waitForEvent(alice, 'voiceState');
    const vsAck = await emitAck(bob, 'voiceState', { active: true });
    assert.equal(vsAck.ok, true);
    const vsEvent = await aliceSeesBobVoice;
    assert.equal(vsEvent.id, bob.id);
    assert.equal(vsEvent.active, true);

    // Self signal rejected
    const selfAck = await emitAck(alice, 'voiceSignal', {
      to: alice.id,
      type: 'offer',
      sdp: { type: 'offer', sdp: 'v=0\r\n' },
    });
    assert.equal(selfAck.ok, false);

    // Nearby peer signal succeeds and relays
    const bobOfferPromise = waitForEvent(bob, 'voiceSignal');
    const nearAck = await emitAck(alice, 'voiceSignal', {
      to: bob.id,
      type: 'offer',
      sdp: { type: 'offer', sdp: 'v=0\r\n' },
    });
    assert.equal(nearAck.ok, true);
    const bobOffer = await bobOfferPromise;
    assert.equal(bobOffer.from, alice.id);
    assert.equal(bobOffer.type, 'offer');

    // Out-of-range peer signal rejected
    const farAck = await emitAck(alice, 'voiceSignal', {
      to: charlie.id,
      type: 'offer',
      sdp: { type: 'offer', sdp: 'v=0\r\n' },
    });
    assert.equal(farAck.ok, false);
    assert.match(farAck.error, /80m/);
  } finally {
    clients.forEach((c) => c.disconnect());
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
