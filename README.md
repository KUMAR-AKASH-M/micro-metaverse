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

## Deploy

Both services ship with Dockerfiles plus a root `docker-compose.yml`:

- `server/Dockerfile` — Node 20 Alpine image running Express + Socket.IO (non-root `node` user, `/health` check, graceful `SIGTERM`/`SIGINT` shutdown)
- `client/Dockerfile` — multi-stage Vite build served statically by nginx (`client/nginx.conf` with SPA fallback)

### Docker Compose

```bash
VITE_MAPBOX_TOKEN=pk.your_mapbox_public_token \
VITE_SERVER_URL=http://localhost:3001 \
ALLOWED_ORIGINS=http://localhost:8080,http://127.0.0.1:8080 \
docker compose up --build
```

- Client: `http://localhost:8080`
- Server: `http://localhost:3001` (`GET /health`)

### Environment variables

| Variable | Service | Purpose |
| --- | --- | --- |
| `VITE_MAPBOX_TOKEN` | Client (build-time) | Mapbox public token for map tiles and place search. Without it the app shows a setup message instead of a blank screen. |
| `VITE_SERVER_URL` | Client (build-time) | Base URL of the Socket.IO server (e.g. `https://api.example.com`). |
| `PORT` | Server (runtime) | HTTP / WebSocket listen port (default `3001`). |
| `ALLOWED_ORIGINS` | Server (runtime) | Comma-separated origins allowed by CORS and Socket.IO (defaults to localhost Vite dev/preview origins). |

### HTTPS for voice chat

Browsers restrict `navigator.mediaDevices.getUserMedia` (push-to-talk voice chat) to **secure contexts** — HTTPS (or `localhost` / `127.0.0.1` for local dev). Serve both the client and server over HTTPS (via a reverse proxy such as Caddy, nginx with TLS, or your platform's TLS terminator) when deploying remotely.

## Layout

- `client/` — React 19 + Vite app (Mapbox map, react-three-map 3D avatar)
- `server/` — Express 5 + socket.io server (`src/server.js`, `src/helpers.js`),
  players and rooms kept in memory

## Notes

- **Future work (out of scope):** Authentication and persistent storage are not implemented; rooms and players live in memory and reset when the server restarts.
- The server handles `SIGTERM` and `SIGINT` gracefully, closing Socket.IO and HTTP connections with a forced timeout fallback.
- If place search fails with a 403, check the Mapbox token's scopes in the Mapbox dashboard.
