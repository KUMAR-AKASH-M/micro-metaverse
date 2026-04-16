// server/src/server.js
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const players = {};

io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  // Register new player
  socket.on('join', (pos) => {
    players[socket.id] = pos;
    io.emit('stateUpdate', players);
  });

  // Handle player movement
  socket.on('move', (pos) => {
    if (players[socket.id]) {
      players[socket.id] = pos;
      io.emit('stateUpdate', players);
    }
  });

  // Handle disconnections
  socket.on('disconnect', () => {
    delete players[socket.id];
    io.emit('stateUpdate', players);
    console.log(`User disconnected: ${socket.id}`);
  });
});

server.listen(3001, () => {
  console.log('Metaverse server running on port 3001');
});