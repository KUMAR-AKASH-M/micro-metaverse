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
  MAX_ROOMS_PER_USER,
  MAX_TOTAL_ROOMS,
  RATE_LIMITS,
  haversine,
  roomChannel,
  validateJoinPayload,
  validateMovePayload,
  validateCreateRoomPayload,
  validateRoomIdPayload,
  validateChatPayload,
  validateVoicePayload,
  serializeMap,
  canAcceptRoom,
  createRateLimiter,
} = require('./helpers');

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
];

function parseAllowedOrigins(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return DEFAULT_ALLOWED_ORIGINS;
  const list = raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return list.length > 0 ? list : DEFAULT_ALLOWED_ORIGINS;
}

function createMetaverseServer({ allowedOrigins } = {}) {
  const origins = allowedOrigins || parseAllowedOrigins(process.env.ALLOWED_ORIGINS);
  const allowAll = origins.includes('*');

  const corsOrigin = (origin, callback) => {
    // Allow non-browser clients (curl, health checks, native/node clients)
    if (!origin || allowAll || origins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin not allowed by CORS: ${origin}`));
  };

  const app = express();
  app.use(cors({ origin: corsOrigin }));

  const players = new Map(); // socketId -> { lat, lng, name, emoji, bearing, isMoving }
  const rooms = new Map();   // roomId   -> { id, name, lat, lng, creatorId, createdAt }
  const rateLimiter = createRateLimiter();

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptime: Math.floor(process.uptime()),
      players: players.size,
      rooms: rooms.size,
    });
  });

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: corsOrigin },
    maxHttpBufferSize: 2 * 1024 * 1024,
  });

  function emitState() {
    io.emit('stateUpdate', serializeMap(players));
  }

  function emitRooms(target = io) {
    target.emit('roomsUpdate', serializeMap(rooms));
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

  io.on('connection', (socket) => {
    console.log(`User connected: ${socket.id}`);

    // ── Join ──────────────────────────────────────────────
    socket.on('join', (payload, ack) => {
      const parsed = validateJoinPayload(payload);
      if (!parsed.ok) {
        ackSafe(ack, { ok: false, error: parsed.error });
        return;
      }
      const { lat, lng, name, emoji } = parsed.value;
      const player = { lat, lng, name, emoji, bearing: 0, isMoving: false };
      players.set(socket.id, player);
      leaveOutOfRangeRooms(socket, player);
      emitState();
      emitRooms(socket);
      ackSafe(ack, { ok: true, id: socket.id });
      console.log(`${name} joined at (${lat}, ${lng})`);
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
      leaveOutOfRangeRooms(socket, player);
      emitState();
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
      const capCheck = canAcceptRoom(rooms, socket.id, MAX_ROOMS_PER_USER, MAX_TOTAL_ROOMS);
      if (!capCheck.ok) {
        ackSafe(ack, { ok: false, error: capCheck.error });
        return;
      }

      const id = uuidv4();
      const { name, lat, lng } = parsed.value;
      rooms.set(id, { id, name, lat, lng, creatorId: socket.id, createdAt: Date.now() });
      emitRooms();
      ackSafe(ack, { ok: true, roomId: id });
      console.log(`Room created: "${name}" at (${lat}, ${lng}) by ${player.name}`);
    });

    // ── Delete Room ───────────────────────────────────────
    socket.on('deleteRoom', (payload, ack) => {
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
      if (room.creatorId !== socket.id) {
        ackSafe(ack, { ok: false, error: 'Only the creator can delete this room' });
        return;
      }
      rooms.delete(room.id);
      io.in(roomChannel(room.id)).socketsLeave(roomChannel(room.id));
      emitRooms();
      ackSafe(ack, { ok: true });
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
        timestamp: Date.now(),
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
        ackSafe(ack, { ok: true });
      } else {
        // Proximity broadcast — only players within CHAT_RADIUS
        for (const [id, p] of players.entries()) {
          const dist = haversine(sender.lat, sender.lng, p.lat, p.lng);
          if (dist <= CHAT_RADIUS) {
            io.to(id).emit('chatMessage', msg);
          }
        }
        ackSafe(ack, { ok: true });
      }
    });

    // ── Voice Message ─────────────────────────────────────
    socket.on('voiceMessage', (payload, ack) => {
      const sender = players.get(socket.id);
      if (!sender) {
        ackSafe(ack, { ok: false, error: 'Join before sending voice' });
        return;
      }
      if (!rateLimiter.allow(socket.id, 'voiceMessage', RATE_LIMITS.voiceMessage)) {
        ackSafe(ack, { ok: false, error: 'Sending voice messages too quickly' });
        return;
      }
      const parsed = validateVoicePayload(payload);
      if (!parsed.ok) {
        ackSafe(ack, { ok: false, error: parsed.error });
        return;
      }

      const { audioData } = parsed.value;
      for (const [id, p] of players.entries()) {
        if (id === socket.id) continue;
        const dist = haversine(sender.lat, sender.lng, p.lat, p.lng);
        if (dist <= VOICE_RADIUS) {
          io.to(id).emit('voiceMessage', {
            senderId: socket.id,
            senderName: sender.name,
            senderEmoji: sender.emoji,
            audioData,
          });
        }
      }
      ackSafe(ack, { ok: true });
    });

    // ── Disconnect ────────────────────────────────────────
    socket.on('disconnect', () => {
      const name = players.get(socket.id)?.name || socket.id;
      players.delete(socket.id);
      rateLimiter.clear(socket.id);
      emitState();
      console.log(`${name} disconnected`);
    });
  });

  return { app, server, io, players, rooms, allowedOrigins: origins };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3001;
  const { server, io, allowedOrigins } = createMetaverseServer();
  server.listen(PORT, () => {
    console.log(`Metaverse server running on port ${PORT}`);
    console.log(`Allowed CORS origins: ${allowedOrigins.join(', ')}`);
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down gracefully...`);

    const forceTimer = setTimeout(() => {
      console.error('Forced shutdown after timeout.');
      process.exit(1);
    }, 5000);
    forceTimer.unref();

    io.close(() => {
      if (!server.listening) {
        clearTimeout(forceTimer);
        console.log('Server stopped cleanly.');
        process.exit(0);
        return;
      }
      server.close((err) => {
        clearTimeout(forceTimer);
        if (err && err.code !== 'ERR_SERVER_NOT_RUNNING') {
          console.error('Error closing HTTP server:', err);
          process.exit(1);
        }
        console.log('Server stopped cleanly.');
        process.exit(0);
      });
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = { createMetaverseServer, parseAllowedOrigins, DEFAULT_ALLOWED_ORIGINS };
