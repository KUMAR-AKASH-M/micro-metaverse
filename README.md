# Micro Metaverse

A mini-metaverse on a real map. Pick a name and an emoji avatar, walk a 3D
character around with WASD or the on-screen D-pad, chat with people near you
(100 m), send voice messages (80 m), and create rooms.

It is universal now, not just LPU: search any place name to fly there, or use
the quick-pick chips (LPU, New Delhi, Mumbai, Bengaluru, Chennai). LPU is the
default landing spot. The current place name shows in the map header, rooms
are only listed within 5 km of where you are, recent places are remembered,
and the Copy link button gives you a shareable link that drops someone into
the same spot.

## Run it

You need a Mapbox public token. It drives both the map and place search
(Geocoding API); a standard public token includes geocoding.

**Server** (port 3001, in-memory, no login, Node >= 20):

```bash
cd server
npm install
npm start
```

Optional `server/.env` (see `server/.env.example`):

```bash
PORT=3001
ALLOWED_ORIGINS=http://localhost:5173,http://localhost:4173,http://127.0.0.1:5173,http://127.0.0.1:4173
```

Health check: `GET /health`. When `ALLOWED_ORIGINS` is unset, localhost Vite dev/preview origins are allowed by default.

**Client:**

```bash
cd client
npm install
```

Create `client/.env` with your token and the server URL:

```bash
VITE_MAPBOX_TOKEN=your_mapbox_public_token
VITE_SERVER_URL=http://localhost:3001
```

Then:

```bash
npm run dev
```

## Layout

- `client/` — React 19 + Vite app (Mapbox map, react-three-map 3D avatar)
- `server/` — Express 5 + socket.io server, one file (`src/server.js`),
  players and rooms kept in memory

## Notes

- The server has no persistence and no auth: rooms and players disappear
  when it restarts.
- If place search fails with a 403, check the Mapbox token's scopes in the
  Mapbox dashboard.
