// server/src/server.js
require('dotenv').config();

const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');

const {
  CHAT_RADIUS,
  VOICE_RADIUS,
  ROOM_RADIUS,
  INTEREST_RADIUS,
  MAX_ROOMS_PER_USER,
  MAX_TOTAL_ROOMS,
  RATE_LIMITS,
  haversine,
  roomChannel,
  serializeMap,
  toPublicPlayer,
  validateJoinPayload,
  validateMovePayload,
  validateCreateRoomPayload,
  validateRoomIdPayload,
  validateChatPayload,
  validateVoiceStatePayload,
  validateVoiceSignalPayload,
  canAcceptRoom,
  createRateLimiter,
} = require('./helpers');
const { createLogger } = require('./logger');
const { openDatabase } = require('./db');
const { createRoomStore, ROOM_TTL_MS } = require('./store');
const {
  TOKEN_TTL_SECONDS,
  resolveAuthSecret,
  resolveGoogleClientId,
  validateGoogleCredentialPayload,
  verifyGoogleIdToken,
  signToken,
  verifyToken,
  extractBearerToken,
  toPublicUser,
  createUserStore,
  createHttpRateLimiter,
  validateProfileUpdatePayload,
} = require('./auth');

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
];

const PRUNE_INTERVAL_MS = 60 * 60 * 1000; // hourly expired-room sweep

function parseAllowedOrigins(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return DEFAULT_ALLOWED_ORIGINS;
  const list = raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return list.length > 0 ? list : DEFAULT_ALLOWED_ORIGINS;
}

function getMemoryStats() {
  const mem = process.memoryUsage();
  return {
    rss: mem.rss,
    heapUsed: mem.heapUsed,
    heapTotal: mem.heapTotal,
  };
}

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
}

function createMetaverseServer({
  allowedOrigins,
  dataDir,
  roomTtlMs = ROOM_TTL_MS,
  authSecret: explicitAuthSecret,
  googleClientId: explicitGoogleClientId,
  googleFetch = globalThis.fetch,
  authTokenTtlSeconds = TOKEN_TTL_SECONDS,
  authRateLimitMax = 20,
  authRateLimitWindowMs = 60 * 1000,
  logger = createLogger(),
  nowFn = () => Date.now(),
} = {}) {
  const origins = allowedOrigins || parseAllowedOrigins(process.env.ALLOWED_ORIGINS);
  const allowAll = origins.includes('*');

  const corsOrigin = (origin, callback) => {
    // Allow non-browser clients (curl, health checks, native/node clients)
    if (!origin || allowAll || origins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin not allowed by CORS: ${origin}`));
  };

  const authSecret = resolveAuthSecret(explicitAuthSecret, logger);
  const googleClientId = resolveGoogleClientId(explicitGoogleClientId, logger);

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '16kb' }));
  app.use(cors({ origin: corsOrigin }));

  const { db, dbPath, dataDir: resolvedDataDir } = openDatabase({ dataDir });
  const roomStore = createRoomStore({
    dataDir: resolvedDataDir,
    db,
    ttlMs: roomTtlMs,
    logger,
    nowFn,
  });
  const userStore = createUserStore(db, { nowFn });

  const players = new Map();        // socketId -> { lat, lng, name, emoji, bearing, isMoving, voiceActive, ownerId, userId, guestId, isGuest }
  const visiblePlayers = new Map(); // socketId -> Set<otherSocketId> (within INTEREST_RADIUS)
  const rooms = roomStore.load();   // roomId   -> { id, name, lat, lng, creatorId (ownerId), createdAt, expiresAt }
  const rateLimiter = createRateLimiter(nowFn);

  const authWriteLimiter = createHttpRateLimiter({
    windowMs: authRateLimitWindowMs,
    maxRequests: authRateLimitMax,
    nowFn,
  });
  const authReadLimiter = createHttpRateLimiter({
    windowMs: authRateLimitWindowMs,
    maxRequests: Math.max(authRateLimitMax * 3, 60),
    nowFn,
  });

  const metrics = {
    connectionsTotal: 0,
    messagesTotal: 0,
    movesTotal: 0,
    roomsCreatedTotal: 0,
    roomsDeletedTotal: 0,
    voiceSignalsTotal: 0,
  };

  logger.info('db_ready', { dbPath, rooms: rooms.size });

  function authenticateRequest(req, res, next) {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const verified = verifyToken(token, authSecret, { nowMs: nowFn() });
    if (!verified.ok) {
      res.status(401).json({ error: verified.error || 'Invalid or expired token' });
      return;
    }
    const user = userStore.findById(verified.userId);
    if (!user) {
      res.status(401).json({ error: 'Account not found' });
      return;
    }
    req.authUser = user;
    next();
  }

  // ── Health & Metrics ──────────────────────────────────
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptime: Math.floor(process.uptime()),
      players: players.size,
      rooms: rooms.size,
      memory: getMemoryStats(),
    });
  });

  app.get('/metrics', (_req, res) => {
    res.json({
      uptime: Math.floor(process.uptime()),
      players: players.size,
      rooms: rooms.size,
      connectionsTotal: metrics.connectionsTotal,
      messagesTotal: metrics.messagesTotal,
      movesTotal: metrics.movesTotal,
      roomsCreatedTotal: metrics.roomsCreatedTotal,
      roomsDeletedTotal: metrics.roomsDeletedTotal,
      voiceSignalsTotal: metrics.voiceSignalsTotal,
      memory: getMemoryStats(),
    });
  });

  // ── Auth API (Google Sign-In only) ────────────────────
  app.post('/api/auth/google', authWriteLimiter, async (req, res) => {
    if (!googleClientId) {
      res.status(503).json({
        error: 'Google sign-in is not configured on the server (set GOOGLE_CLIENT_ID).',
      });
      return;
    }

    const parsed = validateGoogleCredentialPayload(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const verified = await verifyGoogleIdToken(parsed.value.credential, {
      clientId: googleClientId,
      fetchFn: googleFetch,
      nowMs: nowFn(),
    });
    if (!verified.ok) {
      logger.warn('auth_google_rejected', { reason: verified.error, status: verified.status });
      res.status(verified.status || 401).json({ error: verified.error });
      return;
    }

    let user;
    try {
      user = userStore.upsertGoogleUser(verified.profile);
    } catch (err) {
      logger.error('auth_google_upsert_failed', { error: err.message });
      res.status(500).json({ error: 'Failed to sign in with Google' });
      return;
    }

    const token = signToken(user.id, authSecret, { nowMs: nowFn(), ttlSeconds: authTokenTtlSeconds });
    logger.info('auth_google_login', { userId: user.id });
    res.json({ token, user: toPublicUser(user) });
  });

  app.get('/api/auth/me', authReadLimiter, authenticateRequest, (req, res) => {
    res.json({ user: toPublicUser(req.authUser) });
  });

  app.patch('/api/auth/me', authReadLimiter, authenticateRequest, (req, res) => {
    const parsed = validateProfileUpdatePayload(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const updated = userStore.updateProfile(req.authUser.id, parsed.value);
    if (!updated) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    // Keep any live sockets for this user in sync with updated profile.
    for (const [socketId, player] of players.entries()) {
      if (player.userId === updated.id) {
        player.name = updated.name;
        player.emoji = updated.emoji;
        const pub = toPublicPlayer(player);
        io.to(socketId).emit('playerUpdated', { id: socketId, player: pub });
        const visible = visiblePlayers.get(socketId);
        if (visible) {
          for (const otherId of visible) {
            io.to(otherId).emit('playerUpdated', { id: socketId, player: pub });
          }
        }
      }
    }

    res.json({ user: toPublicUser(updated) });
  });

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: corsOrigin },
    maxHttpBufferSize: 256 * 1024,
  });

  function emitRooms(target = io) {
    target.emit('roomsUpdate', serializeMap(rooms));
  }

  function getVisibleSet(socketId) {
    let set = visiblePlayers.get(socketId);
    if (!set) {
      set = new Set();
      visiblePlayers.set(socketId, set);
    }
    return set;
  }

  function clearVisibility(socketId) {
    const mine = visiblePlayers.get(socketId);
    if (mine) {
      for (const otherId of mine) {
        const otherSet = visiblePlayers.get(otherId);
        if (otherSet) otherSet.delete(socketId);
        io.to(otherId).emit('playerLeft', { id: socketId });
      }
      visiblePlayers.delete(socketId);
    }
  }

  function leaveOutOfRangeRooms(socket, player) {
    for (const roomName of socket.rooms) {
      if (!roomName.startsWith('room:')) continue;
      const roomId = roomName.slice(5);
      const room = rooms.get(roomId);
      if (!room || haversine(player.lat, player.lng, room.lat, room.lng) > ROOM_RADIUS) {
        socket.leave(roomName);
      }
    }
  }

  function ackSafe(ack, response) {
    if (typeof ack === 'function') ack(response);
  }

  const pruneTimer = setInterval(() => {
    const pruned = roomStore.pruneExpired(rooms);
    if (pruned > 0) {
      logger.info('rooms_pruned', { pruned, remaining: rooms.size });
      emitRooms();
    }
  }, PRUNE_INTERVAL_MS);
  if (typeof pruneTimer.unref === 'function') pruneTimer.unref();

  io.on('connection', (socket) => {
    metrics.connectionsTotal += 1;
    logger.debug('socket_connected', { socketId: socket.id });

    // ── Join ──────────────────────────────────────────────
    socket.on('join', (payload, ack) => {
      const parsed = validateJoinPayload(payload);
      if (!parsed.ok) {
        logger.warn('join_rejected', { socketId: socket.id, reason: parsed.error });
        ackSafe(ack, { ok: false, error: parsed.error });
        return;
      }

      const { lat, lng, name, emoji, guestId, token } = parsed.value;
      let playerName = name;
      let playerEmoji = emoji;
      let userId = null;
      let ownerId = guestId;
      let isGuest = true;

      if (token) {
        const verified = verifyToken(token, authSecret, { nowMs: nowFn() });
        if (!verified.ok) {
          logger.warn('join_auth_invalid', { socketId: socket.id, reason: verified.error });
          ackSafe(ack, {
            ok: false,
            code: 'AUTH_INVALID',
            error: verified.error || 'Session expired or invalid. Please sign in again.',
          });
          return;
        }
        const user = userStore.findById(verified.userId);
        if (!user) {
          logger.warn('join_auth_user_missing', { socketId: socket.id });
          ackSafe(ack, {
            ok: false,
            code: 'AUTH_INVALID',
            error: 'Account not found. Please sign in again.',
          });
          return;
        }
        userId = user.id;
        ownerId = user.id;
        playerName = user.name;
        playerEmoji = user.emoji;
        isGuest = false;
      }

      // If this socket re-joins, tear down prior visibility links first.
      if (players.has(socket.id)) {
        clearVisibility(socket.id);
      }

      const player = {
        lat,
        lng,
        name: playerName,
        emoji: playerEmoji,
        bearing: 0,
        isMoving: false,
        voiceActive: false,
        ownerId,
        userId,
        guestId: isGuest ? guestId : null,
        isGuest,
      };
      players.set(socket.id, player);
      leaveOutOfRangeRooms(socket, player);

      const publicSelf = toPublicPlayer(player);
      const initialState = { [socket.id]: publicSelf };
      const myVisible = getVisibleSet(socket.id);

      for (const [otherId, other] of players.entries()) {
        if (otherId === socket.id) continue;
        if (haversine(lat, lng, other.lat, other.lng) <= INTEREST_RADIUS) {
          initialState[otherId] = toPublicPlayer(other);
          myVisible.add(otherId);
          getVisibleSet(otherId).add(socket.id);
          io.to(otherId).emit('playerJoined', { id: socket.id, player: publicSelf });
        }
      }

      socket.emit('stateUpdate', initialState);
      emitRooms(socket);
      ackSafe(ack, {
        ok: true,
        id: socket.id,
        ownerId,
        userId,
        guestId: player.guestId,
        name: player.name,
        emoji: player.emoji,
        isGuest,
      });
      logger.info('player_joined', { socketId: socket.id, name: player.name, isGuest, lat, lng });
    });

    // ── Move ──────────────────────────────────────────────
    socket.on('move', (payload) => {
      const player = players.get(socket.id);
      if (!player) return;
      if (!rateLimiter.allow(socket.id, 'move', RATE_LIMITS.move)) return;
      const parsed = validateMovePayload(payload);
      if (!parsed.ok) return;

      player.lat = parsed.value.lat;
      player.lng = parsed.value.lng;
      if (parsed.value.bearing !== undefined) player.bearing = parsed.value.bearing;
      if (parsed.value.isMoving !== undefined) player.isMoving = parsed.value.isMoving;
      metrics.movesTotal += 1;

      leaveOutOfRangeRooms(socket, player);

      const myVisible = getVisibleSet(socket.id);
      const moveDelta = {
        id: socket.id,
        lat: player.lat,
        lng: player.lng,
        bearing: player.bearing,
        isMoving: player.isMoving,
      };
      let publicSelf = null;

      for (const [otherId, other] of players.entries()) {
        if (otherId === socket.id) continue;
        const inRange = haversine(player.lat, player.lng, other.lat, other.lng) <= INTEREST_RADIUS;
        const wasVisible = myVisible.has(otherId);

        if (inRange && !wasVisible) {
          myVisible.add(otherId);
          getVisibleSet(otherId).add(socket.id);
          if (!publicSelf) publicSelf = toPublicPlayer(player);
          io.to(otherId).emit('playerJoined', { id: socket.id, player: publicSelf });
          socket.emit('playerJoined', { id: otherId, player: toPublicPlayer(other) });
        } else if (!inRange && wasVisible) {
          myVisible.delete(otherId);
          getVisibleSet(otherId).delete(socket.id);
          io.to(otherId).emit('playerLeft', { id: socket.id });
          socket.emit('playerLeft', { id: otherId });
        } else if (inRange && wasVisible) {
          io.to(otherId).emit('playerMoved', moveDelta);
        }
      }
    });

    // ── Create Room ───────────────────────────────────────
    socket.on('createRoom', (payload, ack) => {
      const player = players.get(socket.id);
      if (!player) {
        ackSafe(ack, { ok: false, error: 'Join before creating a room' });
        return;
      }
      if (!rateLimiter.allow(socket.id, 'createRoom', RATE_LIMITS.createRoom)) {
        ackSafe(ack, { ok: false, error: 'Creating rooms too quickly' });
        return;
      }
      const parsed = validateCreateRoomPayload(payload);
      if (!parsed.ok) {
        ackSafe(ack, { ok: false, error: parsed.error });
        return;
      }
      const capCheck = canAcceptRoom(rooms, player.ownerId, MAX_ROOMS_PER_USER, MAX_TOTAL_ROOMS);
      if (!capCheck.ok) {
        ackSafe(ack, { ok: false, error: capCheck.error });
        return;
      }

      const id = uuidv4();
      const { name, lat, lng } = parsed.value;
      const createdAt = nowFn();
      const expiresAt = createdAt + roomStore.ttlMs;
      const room = { id, name, lat, lng, creatorId: player.ownerId, createdAt, expiresAt };
      rooms.set(id, room);
      metrics.roomsCreatedTotal += 1;
      roomStore.saveRoom(room);
      emitRooms();
      ackSafe(ack, { ok: true, roomId: id });
      logger.info('room_created', { roomId: id, name, lat, lng, creatorName: player.name, isGuest: player.isGuest });
    });

    // ── Delete Room ───────────────────────────────────────
    socket.on('deleteRoom', (payload, ack) => {
      const player = players.get(socket.id);
      if (!player) {
        ackSafe(ack, { ok: false, error: 'Join before deleting a room' });
        return;
      }
      const parsed = validateRoomIdPayload(payload);
      if (!parsed.ok) {
        ackSafe(ack, { ok: false, error: parsed.error });
        return;
      }
      const room = rooms.get(parsed.value.roomId);
      if (!room) {
        ackSafe(ack, { ok: false, error: 'Room not found' });
        return;
      }
      if (room.creatorId !== player.ownerId) {
        ackSafe(ack, { ok: false, error: 'Only the creator can delete this room' });
        return;
      }
      rooms.delete(room.id);
      metrics.roomsDeletedTotal += 1;
      io.in(roomChannel(room.id)).socketsLeave(roomChannel(room.id));
      roomStore.deleteRoom(room.id);
      emitRooms();
      ackSafe(ack, { ok: true });
      logger.info('room_deleted', { roomId: room.id, name: room.name });
    });

    // ── Join Room (proximity-checked) ─────────────────────
    socket.on('joinRoom', (payload, ack) => {
      const player = players.get(socket.id);
      if (!player) {
        ackSafe(ack, { ok: false, error: 'Join first' });
        return;
      }
      const parsed = validateRoomIdPayload(payload);
      if (!parsed.ok) {
        ackSafe(ack, { ok: false, error: parsed.error });
        return;
      }
      const room = rooms.get(parsed.value.roomId);
      if (!room) {
        ackSafe(ack, { ok: false, error: 'Room not found' });
        return;
      }
      const dist = haversine(player.lat, player.lng, room.lat, room.lng);
      if (dist > ROOM_RADIUS) {
        ackSafe(ack, { ok: false, error: `Move within ${ROOM_RADIUS}m of the room to join` });
        return;
      }
      socket.join(roomChannel(room.id));
      ackSafe(ack, { ok: true, roomId: room.id });
    });

    // ── Leave Room ────────────────────────────────────────
    socket.on('leaveRoom', (payload, ack) => {
      const parsed = validateRoomIdPayload(payload);
      if (!parsed.ok) {
        ackSafe(ack, { ok: false, error: parsed.error });
        return;
      }
      socket.leave(roomChannel(parsed.value.roomId));
      ackSafe(ack, { ok: true });
    });

    // ── Chat Message ──────────────────────────────────────
    socket.on('chatMessage', (payload, ack) => {
      const sender = players.get(socket.id);
      if (!sender) {
        ackSafe(ack, { ok: false, error: 'Join before chatting' });
        return;
      }
      if (!rateLimiter.allow(socket.id, 'chatMessage', RATE_LIMITS.chatMessage)) {
        ackSafe(ack, { ok: false, error: 'Sending messages too quickly' });
        return;
      }
      const parsed = validateChatPayload(payload);
      if (!parsed.ok) {
        ackSafe(ack, { ok: false, error: parsed.error });
        return;
      }

      const { text, roomId } = parsed.value;
      const msg = {
        senderId: socket.id,
        senderName: sender.name,
        senderEmoji: sender.emoji,
        text,
        roomId,
        timestamp: nowFn(),
      };

      if (roomId) {
        const room = rooms.get(roomId);
        if (!room) {
          ackSafe(ack, { ok: false, error: 'Room not found' });
          return;
        }
        const channel = roomChannel(roomId);
        const dist = haversine(sender.lat, sender.lng, room.lat, room.lng);
        if (!socket.rooms.has(channel) || dist > ROOM_RADIUS) {
          socket.leave(channel);
          ackSafe(ack, { ok: false, error: `Join room within ${ROOM_RADIUS}m to chat` });
          return;
        }
        io.to(channel).emit('chatMessage', msg);
        metrics.messagesTotal += 1;
        ackSafe(ack, { ok: true });
      } else {
        // Proximity broadcast — only players within CHAT_RADIUS
        for (const [id, p] of players.entries()) {
          const dist = haversine(sender.lat, sender.lng, p.lat, p.lng);
          if (dist <= CHAT_RADIUS) {
            io.to(id).emit('chatMessage', msg);
          }
        }
        metrics.messagesTotal += 1;
        ackSafe(ack, { ok: true });
      }
    });

    // ── Live Voice State (join / leave voice) ─────────────
    socket.on('voiceState', (payload, ack) => {
      const player = players.get(socket.id);
      if (!player) {
        ackSafe(ack, { ok: false, error: 'Join before toggling voice' });
        return;
      }
      if (!rateLimiter.allow(socket.id, 'voiceState', RATE_LIMITS.voiceState)) {
        ackSafe(ack, { ok: false, error: 'Updating voice state too quickly' });
        return;
      }
      const parsed = validateVoiceStatePayload(payload);
      if (!parsed.ok) {
        ackSafe(ack, { ok: false, error: parsed.error });
        return;
      }
      player.voiceActive = parsed.value.active;
      const visible = visiblePlayers.get(socket.id);
      if (visible) {
        for (const otherId of visible) {
          io.to(otherId).emit('voiceState', { id: socket.id, active: player.voiceActive });
        }
      }
      ackSafe(ack, { ok: true, active: player.voiceActive });
    });

    // ── Live Voice Signaling (WebRTC offer / answer / ice) ─
    socket.on('voiceSignal', (payload, ack) => {
      const sender = players.get(socket.id);
      if (!sender) {
        ackSafe(ack, { ok: false, error: 'Join before using live voice' });
        return;
      }
      if (!rateLimiter.allowWindow(
        socket.id,
        'voiceSignal',
        RATE_LIMITS.voiceSignalWindowMs,
        RATE_LIMITS.voiceSignalMaxPerWindow
      )) {
        ackSafe(ack, { ok: false, error: 'Too many voice signals' });
        return;
      }
      const parsed = validateVoiceSignalPayload(payload);
      if (!parsed.ok) {
        ackSafe(ack, { ok: false, error: parsed.error });
        return;
      }
      const { to, type, sdp, candidate } = parsed.value;
      if (to === socket.id) {
        ackSafe(ack, { ok: false, error: 'Cannot signal self' });
        return;
      }
      const target = players.get(to);
      if (!target) {
        ackSafe(ack, { ok: false, error: 'Target peer not found' });
        return;
      }
      const dist = haversine(sender.lat, sender.lng, target.lat, target.lng);
      if (dist > VOICE_RADIUS) {
        ackSafe(ack, { ok: false, error: `Peer is outside ${VOICE_RADIUS}m voice range` });
        return;
      }

      const outgoing = { from: socket.id, type };
      if (sdp) outgoing.sdp = sdp;
      if (candidate !== undefined) outgoing.candidate = candidate;
      io.to(to).emit('voiceSignal', outgoing);
      metrics.voiceSignalsTotal += 1;
      ackSafe(ack, { ok: true });
    });

    // ── Disconnect ────────────────────────────────────────
    socket.on('disconnect', (reason) => {
      const name = players.get(socket.id)?.name || socket.id;
      clearVisibility(socket.id);
      players.delete(socket.id);
      rateLimiter.clear(socket.id);
      logger.info('player_left', { socketId: socket.id, name, reason });
    });
  });

  let cleanedUp = false;
  function closeCleanup() {
    if (cleanedUp) return;
    cleanedUp = true;
    clearInterval(pruneTimer);
    roomStore.flushSync(rooms);
    try {
      db.close();
    } catch {
      // Ignore already-closed DB
    }
  }

  return {
    app,
    server,
    io,
    db,
    dbPath,
    players,
    rooms,
    roomStore,
    userStore,
    authSecret,
    googleClientId,
    metrics,
    allowedOrigins: origins,
    flushRooms: () => roomStore.flush(rooms),
    closeCleanup,
  };
}

if (require.main === module) {
  const logger = createLogger();
  const PORT = Number(process.env.PORT) || 3001;
  const { server, io, allowedOrigins, closeCleanup } = createMetaverseServer({ logger });
  server.listen(PORT, () => {
    logger.info('server_started', { port: PORT, allowedOrigins });
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('server_shutdown_started', { signal });

    try {
      closeCleanup();
    } catch (err) {
      logger.error('db_close_on_shutdown_failed', { error: err.message });
    }

    const forceTimer = setTimeout(() => {
      logger.error('server_shutdown_timeout');
      process.exit(1);
    }, 5000);
    forceTimer.unref();

    io.close(() => {
      if (!server.listening) {
        clearTimeout(forceTimer);
        logger.info('server_stopped');
        process.exit(0);
        return;
      }
      server.close((err) => {
        clearTimeout(forceTimer);
        if (err && err.code !== 'ERR_SERVER_NOT_RUNNING') {
          logger.error('server_close_error', { error: err.message });
          process.exit(1);
        }
        logger.info('server_stopped');
        process.exit(0);
      });
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = { createMetaverseServer, parseAllowedOrigins, DEFAULT_ALLOWED_ORIGINS };
