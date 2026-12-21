// server/test/helpers.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  MAX_NAME_LEN,
  MAX_ROOM_NAME_LEN,
  MAX_CHAT_LEN,
  MAX_SDP_LEN,
  DEFAULT_EMOJI,
  haversine,
  isValidCoords,
  roomChannel,
  serializeMap,
  toPublicPlayer,
  validateGuestId,
  validateJoinPayload,
  validateMovePayload,
  validateCreateRoomPayload,
  validateRoomIdPayload,
  validateChatPayload,
  validateVoiceStatePayload,
  validateVoiceSignalPayload,
  canAcceptRoom,
  createRateLimiter,
} = require('../src/helpers');

test('haversine computes accurate distances', () => {
  assert.equal(haversine(31.2536, 75.7036, 31.2536, 75.7036), 0);
  const dLat = haversine(0, 0, 1, 0);
  assert.ok(dLat > 111000 && dLat < 111400, `expected ~111.2km, got ${dLat}`);
  const dSmall = haversine(31.2536, 75.7036, 31.25405, 75.7036);
  assert.ok(dSmall > 45 && dSmall < 55, `expected ~50m, got ${dSmall}`);
});

test('isValidCoords rejects non-finite and out-of-range values', () => {
  assert.equal(isValidCoords(31.25, 75.7), true);
  assert.equal(isValidCoords(-90, -180), true);
  assert.equal(isValidCoords(90, 180), true);
  assert.equal(isValidCoords(91, 0), false);
  assert.equal(isValidCoords(0, 181), false);
  assert.equal(isValidCoords(NaN, 0), false);
  assert.equal(isValidCoords(0, Infinity), false);
  assert.equal(isValidCoords('31.25', 75.7), false);
  assert.equal(isValidCoords(null, 0), false);
});

test('validateGuestId enforces safe identifier format', () => {
  assert.equal(validateGuestId('12345678-abcd-ef01-2345-6789abcdef01').ok, true);
  assert.equal(validateGuestId('guest_abc-123').ok, true);
  for (const bad of [null, undefined, '', 'short', 'bad spaces!!', 'a'.repeat(65), 123456789]) {
    assert.equal(validateGuestId(bad).ok, false);
  }
});

test('validateJoinPayload handles guest, token, and malformed inputs', () => {
  const validGuestId = 'guest-alice-1234';
  for (const bad of [
    null,
    undefined,
    'x',
    42,
    [],
    { lat: 999, lng: 0, guestId: validGuestId },
    { lat: 0, lng: '0', guestId: validGuestId },
    { lat: 31.25, lng: 75.7, name: 'Alice' },
    { lat: 31.25, lng: 75.7, name: 'Alice', guestId: 'bad!' },
  ]) {
    assert.equal(validateJoinPayload(bad).ok, false);
  }

  const okDefault = validateJoinPayload({ lat: 31.25, lng: 75.7, name: '   ', emoji: '', guestId: validGuestId });
  assert.equal(okDefault.ok, true);
  assert.equal(okDefault.value.name, 'Anonymous');
  assert.equal(okDefault.value.emoji, DEFAULT_EMOJI);
  assert.equal(okDefault.value.guestId, validGuestId);
  assert.equal(okDefault.value.token, null);

  const okToken = validateJoinPayload({ lat: 31.25, lng: 75.7, token: 'header.payload.sig' });
  assert.equal(okToken.ok, true);
  assert.equal(okToken.value.token, 'header.payload.sig');
  assert.equal(okToken.value.guestId, null);

  const okLong = validateJoinPayload({
    lat: 31.25,
    lng: 75.7,
    name: `  ${'A'.repeat(50)}  `,
    emoji: '🚀',
    guestId: validGuestId,
  });
  assert.equal(okLong.ok, true);
  assert.equal(okLong.value.name.length, MAX_NAME_LEN);
  assert.equal(okLong.value.emoji, '🚀');
});

test('toPublicPlayer strips private fields and includes voiceActive', () => {
  const pub = toPublicPlayer({
    lat: 31.25,
    lng: 75.7,
    name: 'Alice',
    emoji: '🚀',
    bearing: 45,
    isMoving: true,
    voiceActive: true,
    guestId: 'secret-guest-id',
    userId: 'secret-user-id',
    ownerId: 'secret-owner-id',
  });
  assert.equal('guestId' in pub, false);
  assert.equal('userId' in pub, false);
  assert.equal('ownerId' in pub, false);
  assert.deepEqual(pub, {
    lat: 31.25,
    lng: 75.7,
    name: 'Alice',
    emoji: '🚀',
    bearing: 45,
    isMoving: true,
    voiceActive: true,
  });
});

test('validateMovePayload guards against null, invalid coords, bearing, and isMoving', () => {
  assert.equal(validateMovePayload(null).ok, false);
  assert.equal(validateMovePayload({ lat: NaN, lng: 10 }).ok, false);
  assert.deepEqual(validateMovePayload({ lat: 12.3, lng: 45.6 }), {
    ok: true,
    value: { lat: 12.3, lng: 45.6 },
  });
  assert.deepEqual(validateMovePayload({ lat: 12.3, lng: 45.6, bearing: 270, isMoving: true }), {
    ok: true,
    value: { lat: 12.3, lng: 45.6, bearing: -90, isMoving: true },
  });
  assert.deepEqual(validateMovePayload({ lat: 12.3, lng: 45.6, bearing: -270, isMoving: false }), {
    ok: true,
    value: { lat: 12.3, lng: 45.6, bearing: 90, isMoving: false },
  });
  assert.equal(validateMovePayload({ lat: 12.3, lng: 45.6, bearing: NaN }).ok, false);
  assert.equal(validateMovePayload({ lat: 12.3, lng: 45.6, bearing: '90' }).ok, false);
  assert.equal(validateMovePayload({ lat: 12.3, lng: 45.6, isMoving: 'true' }).ok, false);
});

test('validateCreateRoomPayload requires non-empty name and caps length', () => {
  assert.equal(validateCreateRoomPayload(null).ok, false);
  assert.equal(validateCreateRoomPayload({ name: '   ', lat: 0, lng: 0 }).ok, false);
  assert.equal(validateCreateRoomPayload({ name: 123, lat: 0, lng: 0 }).ok, false);
  const ok = validateCreateRoomPayload({ name: `  ${'R'.repeat(60)} `, lat: 10, lng: 20 });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.name.length, MAX_ROOM_NAME_LEN);
});

test('validateRoomIdPayload rejects non-string and empty roomIds', () => {
  assert.equal(validateRoomIdPayload(null).ok, false);
  assert.equal(validateRoomIdPayload({ roomId: 123 }).ok, false);
  assert.equal(validateRoomIdPayload({ roomId: '   ' }).ok, false);
  assert.deepEqual(validateRoomIdPayload({ roomId: ' room-1 ' }), {
    ok: true,
    value: { roomId: 'room-1' },
  });
});

test('validateChatPayload validates text and roomId', () => {
  assert.equal(validateChatPayload(null).ok, false);
  assert.equal(validateChatPayload({ text: '   ' }).ok, false);
  assert.equal(validateChatPayload({ text: 'hi', roomId: 999 }).ok, false);
  const okNearby = validateChatPayload({ text: `  ${'x'.repeat(500)}  ` });
  assert.equal(okNearby.ok, true);
  assert.equal(okNearby.value.text.length, MAX_CHAT_LEN);
  assert.equal(okNearby.value.roomId, null);
  const okRoom = validateChatPayload({ text: 'hello', roomId: 'abc' });
  assert.equal(okRoom.ok, true);
  assert.equal(okRoom.value.roomId, 'abc');
});

test('validateVoiceStatePayload requires boolean active flag', () => {
  assert.equal(validateVoiceStatePayload(null).ok, false);
  assert.equal(validateVoiceStatePayload({ active: 'true' }).ok, false);
  assert.deepEqual(validateVoiceStatePayload({ active: true }), { ok: true, value: { active: true } });
  assert.deepEqual(validateVoiceStatePayload({ active: false }), { ok: true, value: { active: false } });
});

test('validateVoiceSignalPayload validates offer, answer, and ice messages', () => {
  assert.equal(validateVoiceSignalPayload(null).ok, false);
  assert.equal(validateVoiceSignalPayload({ to: '', type: 'offer', sdp: { type: 'offer', sdp: 'v=0' } }).ok, false);
  assert.equal(validateVoiceSignalPayload({ to: 'peer1', type: 'offer', sdp: { type: 'answer', sdp: 'v=0' } }).ok, false);
  assert.equal(
    validateVoiceSignalPayload({ to: 'peer1', type: 'offer', sdp: { type: 'offer', sdp: 'x'.repeat(MAX_SDP_LEN + 1) } }).ok,
    false
  );
  assert.deepEqual(
    validateVoiceSignalPayload({ to: 'peer1', type: 'offer', sdp: { type: 'offer', sdp: 'v=0\r\n' } }),
    { ok: true, value: { to: 'peer1', type: 'offer', sdp: { type: 'offer', sdp: 'v=0\r\n' } } }
  );
  assert.deepEqual(
    validateVoiceSignalPayload({ to: 'peer1', type: 'answer', sdp: { type: 'answer', sdp: 'v=0\r\n' } }),
    { ok: true, value: { to: 'peer1', type: 'answer', sdp: { type: 'answer', sdp: 'v=0\r\n' } } }
  );
  assert.deepEqual(
    validateVoiceSignalPayload({
      to: 'peer1',
      type: 'ice',
      candidate: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0, extraIgnored: true },
    }),
    {
      ok: true,
      value: {
        to: 'peer1',
        type: 'ice',
        candidate: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 },
      },
    }
  );
  assert.equal(validateVoiceSignalPayload({ to: 'peer1', type: 'ice', candidate: { foo: 'bar' } }).ok, false);
  assert.equal(validateVoiceSignalPayload({ to: 'peer1', type: 'unknown' }).ok, false);
});

test('serializeMap and roomChannel produce expected formats', () => {
  const m = new Map([['a', { name: 'Alice' }]]);
  assert.deepEqual(serializeMap(m), { a: { name: 'Alice' } });
  assert.equal(roomChannel('r1'), 'room:r1');
});

test('canAcceptRoom enforces per-user and total caps', () => {
  const rooms = new Map();
  for (let i = 0; i < 2; i += 1) {
    rooms.set(`u1-${i}`, { id: `u1-${i}`, creatorId: 'u1' });
  }
  assert.equal(canAcceptRoom(rooms, 'u1', 2, 10).ok, false);
  assert.equal(canAcceptRoom(rooms, 'u2', 2, 10).ok, true);
  assert.equal(canAcceptRoom(rooms, 'u2', 5, 2).ok, false);
});

test('createRateLimiter throttles per socket/event and window limits', () => {
  let now = 1000;
  const limiter = createRateLimiter(() => now);
  assert.equal(limiter.allow('s1', 'chatMessage', 300), true);
  assert.equal(limiter.allow('s1', 'chatMessage', 300), false);
  assert.equal(limiter.allow('s2', 'chatMessage', 300), true);
  now = 1350;
  assert.equal(limiter.allow('s1', 'chatMessage', 300), true);

  assert.equal(limiter.allowWindow('s1', 'voiceSignal', 1000, 2), true);
  assert.equal(limiter.allowWindow('s1', 'voiceSignal', 1000, 2), true);
  assert.equal(limiter.allowWindow('s1', 'voiceSignal', 1000, 2), false);
  now = 2500;
  assert.equal(limiter.allowWindow('s1', 'voiceSignal', 1000, 2), true);

  limiter.clear('s1');
  assert.equal(limiter.allow('s1', 'chatMessage', 300), true);
});
