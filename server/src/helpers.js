// server/src/helpers.js
// Pure validation, distance, room-scoping, and rate-limiting helpers.

const CHAT_RADIUS = 100; // metres — text chat range
const VOICE_RADIUS = 80; // metres — live WebRTC voice range
const ROOM_RADIUS = 100; // metres — room join/chat range
const INTEREST_RADIUS = 5000; // metres — spatial interest filter for player presence/deltas

const MAX_NAME_LEN = 20;
const MAX_ROOM_NAME_LEN = 30;
const MAX_CHAT_LEN = 300;
const MAX_EMOJI_LEN = 16;
const MAX_ROOM_ID_LEN = 100;
const MAX_SOCKET_ID_LEN = 64;
const MAX_SDP_LEN = 65_536;
const MAX_ICE_JSON_LEN = 4_096;
const MAX_TOKEN_LEN = 2_048;

const GUEST_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

const MAX_ROOMS_PER_USER = 5;
const MAX_TOTAL_ROOMS = 200;

const DEFAULT_EMOJI = '🧑‍💻';

const RATE_LIMITS = {
  move: 50,          // ms (~20/sec max; client sends ~12Hz)
  chatMessage: 300,  // ms (~3/sec max)
  createRoom: 2000,  // ms (1 every 2s max)
  voiceState: 250,   // ms (4/sec max)
  voiceSignalWindowMs: 2000,
  voiceSignalMaxPerWindow: 80, // generous for WebRTC ICE candidate bursts
};

function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(Δφ / 2) ** 2 +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidCoords(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function roomChannel(roomId) {
  return `room:${roomId}`;
}

function serializeMap(map) {
  return Object.fromEntries(map);
}

function validateGuestId(guestId) {
  if (typeof guestId !== 'string') {
    return { ok: false, error: 'Invalid guestId' };
  }
  const trimmed = guestId.trim();
  if (!GUEST_ID_RE.test(trimmed)) {
    return { ok: false, error: 'Invalid guestId format' };
  }
  return { ok: true, value: trimmed };
}

function toPublicPlayer(player) {
  return {
    lat: player.lat,
    lng: player.lng,
    name: player.name,
    emoji: player.emoji,
    bearing: player.bearing,
    isMoving: player.isMoving,
    voiceActive: Boolean(player.voiceActive),
  };
}

function validateJoinPayload(payload) {
  if (!isPlainObject(payload)) {
    return { ok: false, error: 'Invalid join payload' };
  }
  const { lat, lng, name, emoji, guestId, token } = payload;
  if (!isValidCoords(lat, lng)) {
    return { ok: false, error: 'Invalid coordinates' };
  }

  let cleanToken = null;
  if (token !== undefined && token !== null && token !== '') {
    if (typeof token !== 'string' || token.length > MAX_TOKEN_LEN) {
      return { ok: false, error: 'Invalid auth token' };
    }
    cleanToken = token.trim();
  }

  let validGuestId = null;
  if (cleanToken) {
    // When a token is supplied, guestId is optional.
    if (guestId !== undefined && guestId !== null && guestId !== '') {
      const parsedGuestId = validateGuestId(guestId);
      if (parsedGuestId.ok) validGuestId = parsedGuestId.value;
    }
  } else {
    const parsedGuestId = validateGuestId(guestId);
    if (!parsedGuestId.ok) {
      return parsedGuestId;
    }
    validGuestId = parsedGuestId.value;
  }

  const cleanName = cleanText(name, MAX_NAME_LEN) || 'Anonymous';
  const cleanEmoji = cleanText(emoji, MAX_EMOJI_LEN) || DEFAULT_EMOJI;
  return {
    ok: true,
    value: {
      lat,
      lng,
      name: cleanName,
      emoji: cleanEmoji,
      guestId: validGuestId,
      token: cleanToken,
    },
  };
}

function normalizeBearing(deg) {
  let b = deg % 360;
  if (b > 180) b -= 360;
  if (b < -180) b += 360;
  return b === 0 ? 0 : b;
}

function validateMovePayload(payload) {
  if (!isPlainObject(payload)) {
    return { ok: false, error: 'Invalid move payload' };
  }
  const { lat, lng, bearing, isMoving } = payload;
  if (!isValidCoords(lat, lng)) {
    return { ok: false, error: 'Invalid coordinates' };
  }
  const value = { lat, lng };
  if (bearing !== undefined) {
    if (typeof bearing !== 'number' || !Number.isFinite(bearing)) {
      return { ok: false, error: 'Invalid bearing' };
    }
    value.bearing = normalizeBearing(bearing);
  }
  if (isMoving !== undefined) {
    if (typeof isMoving !== 'boolean') {
      return { ok: false, error: 'Invalid isMoving flag' };
    }
    value.isMoving = isMoving;
  }
  return { ok: true, value };
}

function validateCreateRoomPayload(payload) {
  if (!isPlainObject(payload)) {
    return { ok: false, error: 'Invalid createRoom payload' };
  }
  const { name, lat, lng } = payload;
  if (!isValidCoords(lat, lng)) {
    return { ok: false, error: 'Invalid coordinates' };
  }
  const cleanName = cleanText(name, MAX_ROOM_NAME_LEN);
  if (!cleanName) {
    return { ok: false, error: 'Room name is required' };
  }
  return { ok: true, value: { name: cleanName, lat, lng } };
}

function validateRoomIdPayload(payload) {
  if (!isPlainObject(payload)) {
    return { ok: false, error: 'Invalid room payload' };
  }
  const { roomId } = payload;
  if (typeof roomId !== 'string') {
    return { ok: false, error: 'Invalid roomId' };
  }
  const trimmed = roomId.trim();
  if (!trimmed || trimmed.length > MAX_ROOM_ID_LEN) {
    return { ok: false, error: 'Invalid roomId' };
  }
  return { ok: true, value: { roomId: trimmed } };
}

function validateChatPayload(payload) {
  if (!isPlainObject(payload)) {
    return { ok: false, error: 'Invalid chat payload' };
  }
  const { text, roomId } = payload;
  const trimmed = cleanText(text, MAX_CHAT_LEN);
  if (!trimmed) {
    return { ok: false, error: 'Empty message' };
  }
  let validRoomId = null;
  if (roomId !== undefined && roomId !== null && roomId !== '') {
    if (typeof roomId !== 'string') {
      return { ok: false, error: 'Invalid roomId' };
    }
    const trimmedRoomId = roomId.trim();
    if (!trimmedRoomId || trimmedRoomId.length > MAX_ROOM_ID_LEN) {
      return { ok: false, error: 'Invalid roomId' };
    }
    validRoomId = trimmedRoomId;
  }
  return { ok: true, value: { text: trimmed, roomId: validRoomId } };
}

function validateVoiceStatePayload(payload) {
  if (!isPlainObject(payload)) {
    return { ok: false, error: 'Invalid voiceState payload' };
  }
  if (typeof payload.active !== 'boolean') {
    return { ok: false, error: 'active must be a boolean' };
  }
  return { ok: true, value: { active: payload.active } };
}

function validateVoiceSignalPayload(payload) {
  if (!isPlainObject(payload)) {
    return { ok: false, error: 'Invalid voiceSignal payload' };
  }
  const { to, type, sdp, candidate } = payload;
  if (typeof to !== 'string') {
    return { ok: false, error: 'Invalid target socket id' };
  }
  const targetId = to.trim();
  if (!targetId || targetId.length > MAX_SOCKET_ID_LEN) {
    return { ok: false, error: 'Invalid target socket id' };
  }

  if (type === 'offer' || type === 'answer') {
    if (!isPlainObject(sdp)) {
      return { ok: false, error: 'Invalid SDP payload' };
    }
    if (sdp.type !== type || typeof sdp.sdp !== 'string' || sdp.sdp.length === 0 || sdp.sdp.length > MAX_SDP_LEN) {
      return { ok: false, error: 'Invalid SDP description' };
    }
    return {
      ok: true,
      value: {
        to: targetId,
        type,
        sdp: { type: sdp.type, sdp: sdp.sdp },
      },
    };
  }

  if (type === 'ice') {
    if (candidate === null) {
      return { ok: true, value: { to: targetId, type: 'ice', candidate: null } };
    }
    if (!isPlainObject(candidate) || typeof candidate.candidate !== 'string') {
      return { ok: false, error: 'Invalid ICE candidate' };
    }
    let serialized;
    try {
      serialized = JSON.stringify(candidate);
    } catch {
      return { ok: false, error: 'Invalid ICE candidate' };
    }
    if (serialized.length > MAX_ICE_JSON_LEN) {
      return { ok: false, error: 'ICE candidate exceeds size limit' };
    }
    const cleanCandidate = {
      candidate: candidate.candidate,
      ...(typeof candidate.sdpMid === 'string' || candidate.sdpMid === null ? { sdpMid: candidate.sdpMid } : {}),
      ...(typeof candidate.sdpMLineIndex === 'number' || candidate.sdpMLineIndex === null
        ? { sdpMLineIndex: candidate.sdpMLineIndex }
        : {}),
      ...(typeof candidate.usernameFragment === 'string' ? { usernameFragment: candidate.usernameFragment } : {}),
    };
    return { ok: true, value: { to: targetId, type: 'ice', candidate: cleanCandidate } };
  }

  return { ok: false, error: 'Invalid voiceSignal type' };
}

function canAcceptRoom(roomsMap, creatorId, maxPerUser = MAX_ROOMS_PER_USER, maxTotal = MAX_TOTAL_ROOMS) {
  if (roomsMap.size >= maxTotal) {
    return { ok: false, error: `Maximum total rooms (${maxTotal}) reached` };
  }
  let owned = 0;
  for (const room of roomsMap.values()) {
    if (room.creatorId === creatorId) owned += 1;
  }
  if (owned >= maxPerUser) {
    return { ok: false, error: `Maximum rooms per user (${maxPerUser}) reached` };
  }
  return { ok: true };
}

function createRateLimiter(nowFn = () => Date.now()) {
  const lastEventAt = new Map(); // socketId -> Map<eventName, timestampMs>
  const windows = new Map();     // socketId -> Map<eventName, { count, resetAt }>

  return {
    allow(socketId, eventName, minIntervalMs) {
      const now = nowFn();
      let perSocket = lastEventAt.get(socketId);
      if (!perSocket) {
        perSocket = new Map();
        lastEventAt.set(socketId, perSocket);
      }
      const prev = perSocket.get(eventName);
      if (prev !== undefined && now - prev < minIntervalMs) {
        return false;
      }
      perSocket.set(eventName, now);
      return true;
    },
    allowWindow(socketId, eventName, windowMs, maxCount) {
      const now = nowFn();
      let perSocket = windows.get(socketId);
      if (!perSocket) {
        perSocket = new Map();
        windows.set(socketId, perSocket);
      }
      let bucket = perSocket.get(eventName);
      if (!bucket || now >= bucket.resetAt) {
        bucket = { count: 0, resetAt: now + windowMs };
        perSocket.set(eventName, bucket);
      }
      bucket.count += 1;
      return bucket.count <= maxCount;
    },
    clear(socketId) {
      lastEventAt.delete(socketId);
      windows.delete(socketId);
    },
  };
}

module.exports = {
  CHAT_RADIUS,
  VOICE_RADIUS,
  ROOM_RADIUS,
  INTEREST_RADIUS,
  MAX_NAME_LEN,
  MAX_ROOM_NAME_LEN,
  MAX_CHAT_LEN,
  MAX_EMOJI_LEN,
  MAX_ROOM_ID_LEN,
  MAX_SOCKET_ID_LEN,
  MAX_SDP_LEN,
  MAX_ICE_JSON_LEN,
  MAX_TOKEN_LEN,
  MAX_ROOMS_PER_USER,
  MAX_TOTAL_ROOMS,
  DEFAULT_EMOJI,
  GUEST_ID_RE,
  RATE_LIMITS,
  haversine,
  isPlainObject,
  isValidCoords,
  cleanText,
  roomChannel,
  serializeMap,
  toPublicPlayer,
  validateGuestId,
  normalizeBearing,
  validateJoinPayload,
  validateMovePayload,
  validateCreateRoomPayload,
  validateRoomIdPayload,
  validateChatPayload,
  validateVoiceStatePayload,
  validateVoiceSignalPayload,
  canAcceptRoom,
  createRateLimiter,
};
