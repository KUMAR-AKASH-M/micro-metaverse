// server/src/server.js
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const players = {}; // { [socketId]: { lat, lng, name } }
const rooms   = {}; // { [roomId]: { id, name, lat, lng, creatorId, createdAt } }

// --- Haversine distance in metres ---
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

const CHAT_RADIUS   = 100; // metres — text chat range
const VOICE_RADIUS  = 80;  // metres — voice range

io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  // ── Join ──────────────────────────────────────────────
  socket.on('join', ({ lat, lng, name }) => {
    players[socket.id] = { lat, lng, name: name || 'Anonymous' };
    io.emit('stateUpdate', players);
    socket.emit('roomsUpdate', rooms);
    console.log(`${players[socket.id].name} joined at (${lat}, ${lng})`);
  });

  // ── Move ──────────────────────────────────────────────
  socket.on('move', ({ lat, lng }) => {
    if (!players[socket.id]) return;
    players[socket.id].lat = lat;
    players[socket.id].lng = lng;
    io.emit('stateUpdate', players);
  });

  // ── Create Room ───────────────────────────────────────
  socket.on('createRoom', ({ name, lat, lng }) => {
    if (!players[socket.id]) return;
    const id = uuidv4();
    rooms[id] = { id, name, lat, lng, creatorId: socket.id, createdAt: Date.now() };
    io.emit('roomsUpdate', rooms);
    console.log(`Room created: "${name}" at (${lat}, ${lng}) by ${players[socket.id].name}`);
  });

  // ── Delete Room ───────────────────────────────────────
  socket.on('deleteRoom', ({ roomId }) => {
    if (!rooms[roomId]) return;
    if (rooms[roomId].creatorId !== socket.id) return; // only creator can delete
    delete rooms[roomId];
    io.emit('roomsUpdate', rooms);
  });

  // ── Chat Message ──────────────────────────────────────
  socket.on('chatMessage', ({ text, roomId }) => {
    const sender = players[socket.id];
    if (!sender) return;
    const trimmed = String(text).trim().slice(0, 300);
    if (!trimmed) return;

    const msg = {
      senderId: socket.id,
      senderName: sender.name,
      text: trimmed,
      roomId: roomId || null,
      timestamp: Date.now(),
    };

    if (roomId) {
      // Room-scoped broadcast — send to everyone (room presence checked client-side)
      io.emit('chatMessage', msg);
    } else {
      // Proximity broadcast — only players within CHAT_RADIUS
      Object.entries(players).forEach(([id, p]) => {
        const dist = haversine(sender.lat, sender.lng, p.lat, p.lng);
        if (dist <= CHAT_RADIUS) {
          io.to(id).emit('chatMessage', msg);
        }
      });
    }
  });

  // ── Voice Message ─────────────────────────────────────
  socket.on('voiceMessage', ({ audioData }) => {
    const sender = players[socket.id];
    if (!sender || !audioData) return;

    // Broadcast only to players within VOICE_RADIUS
    Object.entries(players).forEach(([id, p]) => {
      if (id === socket.id) return;
      const dist = haversine(sender.lat, sender.lng, p.lat, p.lng);
      if (dist <= VOICE_RADIUS) {
        io.to(id).emit('voiceMessage', {
          senderId: socket.id,
          senderName: sender.name,
          audioData,
        });
      }
    });
  });

  // ── Disconnect ────────────────────────────────────────
  socket.on('disconnect', () => {
    const name = players[socket.id]?.name || socket.id;
    delete players[socket.id];
    io.emit('stateUpdate', players);
    console.log(`${name} disconnected`);
  });
});

server.listen(3001, () => {
  console.log('Metaverse server running on port 3001');
});