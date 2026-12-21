# Micro Metaverse

A mini-metaverse on a real map. Pick a name and an emoji avatar, walk a 3D
character around with WASD or the on-screen D-pad, chat with people near you
(100 m), send voice messages (80 m), and create persistent rooms.

It is universal now, not just LPU: search any place name to fly there, or use
the quick-pick chips (LPU, New Delhi, Mumbai, Bengaluru, Chennai). LPU is the
default landing spot. The current place name shows in the map header, rooms
are only listed within 5 km of where you are, recent places are remembered,
and the Copy link button gives you a shareable link that drops someone into
the same spot.

## Run it

You need a Mapbox public token. It drives both the map and place search
(Geocoding API); a standard public token includes geocoding.

**Server** (port 3001, disk-persisted rooms, guest identity, Node >= 20):

```bash
cd server
npm install
npm start
```

Optional `server/.env` (see `server/.env.example`):

```bash
PORT=3001
ALLOWED_ORIGINS=http://localhost:5173,http://localhost:4173,http://127.0.0.1:5173,http://127.0.0.1:4173
DATA_DIR=
LOG_LEVEL=info
```

Endpoints:
- `GET /health` — status, uptime, current `players` / `rooms` counts, and `memory` (`rss`, `heapUsed`, `heapTotal`).
- `GET /metrics` — JSON counters (`connectionsTotal`, `messagesTotal`, `movesTotal`, `roomsCreatedTotal`, `roomsDeletedTotal`, `uptime`, `players`, `rooms`, `memory`).

When `ALLOWED_ORIGINS` is unset, localhost Vite dev/preview origins are allowed by default.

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

- `server/Dockerfile` — Node 20 Alpine image running Express + Socket.IO (non-root `node` user, writable `/app/data` directory, `/health` check, graceful `SIGTERM`/`SIGINT` shutdown with synchronous room flush)
- `client/Dockerfile` — multi-stage Vite build served statically by nginx (`client/nginx.conf` with SPA fallback)

### Docker Compose

```bash
VITE_MAPBOX_TOKEN=pk.your_mapbox_public_token \
VITE_SERVER_URL=http://localhost:3001 \
ALLOWED_ORIGINS=http://localhost:8080,http://127.0.0.1:8080 \
docker compose up --build
```

- Client: `http://localhost:8080`
- Server: `http://localhost:3001` (`GET /health`, `GET /metrics`)
- Persisted rooms are stored in the `server_data` named volume mounted at `/app/data`.

### Environment variables

| Variable | Service | Purpose |
| --- | --- | --- |
| `VITE_MAPBOX_TOKEN` | Client (build-time) | Mapbox public token for map tiles and place search. Without it the app shows a setup message instead of a blank screen. |
| `VITE_SERVER_URL` | Client (build-time) | Base URL of the Socket.IO server (e.g. `https://api.example.com`). |
| `PORT` | Server (runtime) | HTTP / WebSocket listen port (default `3001`). |
| `ALLOWED_ORIGINS` | Server (runtime) | Comma-separated origins allowed by CORS and Socket.IO (defaults to localhost Vite dev/preview origins). |
| `DATA_DIR` | Server (runtime) | Directory for atomic JSON room persistence (`rooms.json`). Defaults to `server/data` (gitignored). |
| `LOG_LEVEL` | Server (runtime) | Structured JSON log threshold: `debug`, `info`, `warn`, `error`, or `silent` (default `info`). |

### HTTPS for voice chat

Browsers restrict `navigator.mediaDevices.getUserMedia` (push-to-talk voice chat) to **secure contexts** — HTTPS (or `localhost` / `127.0.0.1` for local dev). Serve both the client and server over HTTPS (via a reverse proxy such as Caddy, nginx with TLS, or your platform's TLS terminator) when deploying remotely.

## Architecture

- **Client (`client/`)** — React 19 + Vite app (Mapbox map, `react-three-map` 3D avatar).
  - Persistent guest identity (`src/lib/identity.js`) generates and stores `{ guestId, name, emoji }` in `localStorage` so room ownership survives reconnects and restarts without accounts or passwords.
  - UI overlays are split into `HUD.jsx`, `ChatPanel.jsx`, `DPad.jsx`, `ErrorToast.jsx`, and `ErrorBoundary.jsx`.
  - Handles Socket.IO delta events (`stateUpdate` on join, `playerJoined`, `playerMoved`, `playerLeft`) and surfaces socket/server errors in a global dismissible toast.
- **Server (`server/`)** — Express 5 + Socket.IO server.
  - `src/server.js` — HTTP/WS server with security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `X-XSS-Protection`, `Cross-Origin-Resource-Policy`, conditional `HSTS`, `x-powered-by` disabled), `16kb` JSON body limit, `/health`, and `/metrics`.
  - `src/store.js` — Atomic JSON room persistence (`rooms.json` via temp file + rename), debounced saves on create/delete, synchronous flush on `SIGTERM`/`SIGINT`, and 7-day TTL expiration (pruned on load, save, and hourly).
  - `src/helpers.js` — Validation (including `guestId` format), distance math, room caps, rate limits, and `toPublicPlayer` (strips private `guestId` before broadcast).
  - `src/logger.js` — Single-line JSON structured logger with level filtering and no per-move log spam.
  - **Delta sync & spatial interest:** Full player state is sent only to a joining socket. Movement, join, and leave events are sent as single-player deltas (`playerJoined`, `playerMoved`, `playerLeft`) filtered symmetrically to a 5 km interest radius (`INTEREST_RADIUS`).

## Scaling Limits & Trade-offs

- **Single-process persistence:** Rooms are stored in a local JSON file (`rooms.json`) and active players live in memory. This works cleanly for a single instance, but does not support horizontal scaling across multiple server processes without replacing the store with a shared database (e.g. Postgres) and adding a Socket.IO Redis adapter.
- **Guest identity trust model:** There are no passwords or cryptographic sessions. Room deletion checks the client-supplied `guestId` stored in `localStorage` (private `guestId` values are stripped from broadcasts to prevent trivial spoofing), which is appropriate for casual guest ownership but not high-security access control. Clearing browser storage generates a new `guestId`.
- **O(N) spatial interest scan:** On each throttled move, the server scans all connected players to update 5 km visibility sets and broadcast deltas. At hundreds of concurrent players this is fast in Node; at thousands it would benefit from a spatial grid/geohash index.
- **Rooms broadcast globally:** Room creates/deletes emit the full `roomsUpdate` map (capped at `MAX_TOTAL_ROOMS = 200`); the client filters display to 5 km around the current location.
- **Voice relay:** Push-to-talk clips are base64-encoded and relayed over Socket.IO (capped at ~1.1 MB per clip) rather than streamed via WebRTC.
- The server handles `SIGTERM` and `SIGINT` gracefully, flushing pending room writes and closing Socket.IO and HTTP connections with a forced timeout fallback.
- If place search fails with a 403, check the Mapbox token's scopes in the Mapbox dashboard.
