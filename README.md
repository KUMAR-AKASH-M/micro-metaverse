# Micro Metaverse

A mini-metaverse on a real map. Sign in with Google or jump in as a guest,
walk a 3D character around with WASD or the on-screen D-pad, chat with people
near you (100 m), talk in live proximity voice (80 m via WebRTC), and create
persistent rooms stored in SQLite.

It is universal now, not just LPU: search any place name to fly there, or use
the quick-pick chips (LPU, New Delhi, Mumbai, Bengaluru, Chennai). LPU is the
default landing spot. The current place name shows in the map header, rooms
are only listed within 5 km of where you are, recent places are remembered,
and the Copy link button gives you a shareable link that drops someone into
the same spot.

## Run it

You need a Mapbox public token. It drives both the map and place search
(Geocoding API); a standard public token includes geocoding.

**Server** (port 3001, built-in `node:sqlite` DB, Google Sign-In + guest mode, **Node >= 22.5**):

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
AUTH_SECRET=
GOOGLE_CLIENT_ID=
LOG_LEVEL=info
```

Endpoints:
- `GET /health` — status, uptime, current `players` / `rooms` counts, and `memory` (`rss`, `heapUsed`, `heapTotal`).
- `GET /metrics` — JSON counters (`connectionsTotal`, `messagesTotal`, `movesTotal`, `roomsCreatedTotal`, `roomsDeletedTotal`, `voiceSignalsTotal`, `uptime`, `players`, `rooms`, `memory`).
- `POST /api/auth/google` — accepts `{ credential }` (Google Identity Services ID token), verifies it via Google's `tokeninfo` endpoint (`aud`, `iss`, `exp`, `email_verified`), upserts the user in SQLite, and returns `{ token, user }`. Returns `503` if `GOOGLE_CLIENT_ID` is unset. Rate-limited per IP.
- `GET /api/auth/me` — returns `{ user }` for the bearer token.
- `PATCH /api/auth/me` — updates account `name` and/or `emoji` (synced live to any active sockets for that user).

When `ALLOWED_ORIGINS` is unset, localhost Vite dev/preview origins are allowed by default.

**Client:**

```bash
cd client
npm install
```

Create `client/.env` (see `client/.env.example`):

```bash
VITE_MAPBOX_TOKEN=your_mapbox_public_token
VITE_SERVER_URL=http://localhost:3001
VITE_GOOGLE_CLIENT_ID=
VITE_TURN_URL=
VITE_TURN_USERNAME=
VITE_TURN_CREDENTIAL=
```

Then:

```bash
npm run dev
```

## Google Sign-In Setup (Accounts)

Authentication uses **Google Sign-In only** (no email/password registration or
passwords). Guest mode always remains available.

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External** (or Internal for Workspace).
   - Fill in the app name, support email, and developer contact email.
3. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - **Authorized JavaScript origins**: add:
     - `http://localhost:5173` (local Vite dev server)
     - `http://127.0.0.1:5173` (if you open the dev server via loopback IP)
     - Your production origin, e.g. `https://app.yourdomain.com`
   - No redirect URI is required for the Google Identity Services popup/button flow.
4. Copy the generated **Client ID** (`*.apps.googleusercontent.com`) and set it in both:
   - `client/.env`: `VITE_GOOGLE_CLIENT_ID=<your-client-id>`
   - `server/.env`: `GOOGLE_CLIENT_ID=<your-client-id>`
5. Set a persistent `AUTH_SECRET` on the server (used to sign HMAC-SHA256 app tokens with a 30-day expiry):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
   If `AUTH_SECRET` is omitted, the server generates an ephemeral dev secret and logs a warning; sessions will invalidate on server restart.

If `VITE_GOOGLE_CLIENT_ID` is unset on the client, the Google Sign-In button is hidden, a short setup note is shown, and guest mode continues to work normally.

## Database (`node:sqlite`)

- Uses Node's built-in `node:sqlite` (`DatabaseSync`) — zero extra native dependencies.
- Stored at `DATA_DIR/app.db` (defaults to `server/data/app.db`).
- Tables:
  - `users(id, google_sub UNIQUE, email UNIQUE, name, emoji, picture, created_at)`
  - `rooms(id, name, lat, lng, creator_id, created_at, expires_at)`
- **Automatic migration:** If a legacy `DATA_DIR/rooms.json` exists on startup, valid unexpired rooms are imported into SQLite and the file is renamed to `rooms.json.migrated`.
- Expired rooms (7-day TTL) are pruned on load and hourly.
- Tests use isolated temporary directories / temp databases.

## Live Proximity Voice (WebRTC)

- Recorded push-to-talk voice clips (`voiceMessage`) have been **replaced** by live proximity **WebRTC mesh audio** for players within **80 m** (`VOICE_RADIUS`).
- Use the **Join voice** button below the D-pad to enable your mic, then **Mute / Unmute** or **Leave voice**.
- Signaling (`voiceState`, `voiceSignal` for `offer`/`answer`/`ice`) is relayed over Socket.IO with payload validation, rate limiting, and **server-side 80 m proximity enforcement**.
- Remote peer audio streams play via managed `<audio>` elements that are cleaned up automatically when leaving voice, moving out of range, or disconnecting.
- Uses public Google STUN servers by default. For users behind strict NATs/firewalls, configure an optional TURN server via `VITE_TURN_URL`, `VITE_TURN_USERNAME`, and `VITE_TURN_CREDENTIAL`.
- Browsers require a **secure context** (HTTPS, or `localhost` / `127.0.0.1`) for `navigator.mediaDevices.getUserMedia`.

## Deploy

Both services ship with Dockerfiles plus a root `docker-compose.yml`:

- `server/Dockerfile` — Node image running Express + Socket.IO (non-root `node` user, writable `/app/data` directory, `/health` check, graceful `SIGTERM`/`SIGINT` shutdown with SQLite flush/close)
- `client/Dockerfile` — multi-stage Vite build served statically by nginx (`client/nginx.conf` with SPA fallback)

### Docker Compose

```bash
VITE_MAPBOX_TOKEN=pk.your_mapbox_public_token \
VITE_SERVER_URL=http://localhost:3001 \
VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com \
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com \
AUTH_SECRET=your-long-random-secret \
ALLOWED_ORIGINS=http://localhost:8080,http://127.0.0.1:8080 \
docker compose up --build
```

- Client: `http://localhost:8080`
- Server: `http://localhost:3001` (`GET /health`, `GET /metrics`)
- SQLite database (`app.db`) is stored in the `server_data` named volume mounted at `/app/data`.

### Environment variables

| Variable | Service | Purpose |
| --- | --- | --- |
| `VITE_MAPBOX_TOKEN` | Client (build-time) | Mapbox public token for map tiles and place search. Without it the app shows a setup message instead of a blank screen. |
| `VITE_SERVER_URL` | Client (build-time) | Base URL of the Socket.IO / API server (e.g. `https://api.example.com`). |
| `VITE_GOOGLE_CLIENT_ID` | Client (build-time) | Google OAuth 2.0 Web Client ID. When unset, Google Sign-In button is hidden and guest mode works with a setup note. |
| `VITE_TURN_URL` | Client (build-time, optional) | TURN server URL (e.g. `turn:turn.example.com:3478`) for WebRTC relay across strict NATs. |
| `VITE_TURN_USERNAME` | Client (build-time, optional) | Username for the TURN server. |
| `VITE_TURN_CREDENTIAL` | Client (build-time, optional) | Credential/password for the TURN server. |
| `PORT` | Server (runtime) | HTTP / WebSocket listen port (default `3001`). |
| `ALLOWED_ORIGINS` | Server (runtime) | Comma-separated origins allowed by CORS and Socket.IO (defaults to localhost Vite dev/preview origins). |
| `DATA_DIR` | Server (runtime) | Directory for SQLite `app.db` and legacy `rooms.json` migration. Defaults to `server/data` (gitignored). |
| `AUTH_SECRET` | Server (runtime) | Secret for HMAC-SHA256 app session tokens (30-day expiry). Generates an ephemeral dev secret with a warning if unset. |
| `GOOGLE_CLIENT_ID` | Server (runtime) | Google OAuth 2.0 Web Client ID used to verify `aud` on Google ID tokens. Must match `VITE_GOOGLE_CLIENT_ID`. |
| `LOG_LEVEL` | Server (runtime) | Structured JSON log threshold: `debug`, `info`, `warn`, `error`, or `silent` (default `info`). |

## Architecture

- **Client (`client/`)** — React 19 + Vite app (Mapbox map, `react-three-map` 3D avatar).
  - `src/lib/auth.js` + `src/components/GoogleSignInButton.jsx` — Google Identity Services sign-in, token storage in `localStorage`, profile update via `PATCH /api/auth/me`, and graceful guest fallback.
  - `src/lib/identity.js` — persistent guest identity (`{ guestId, name, emoji }`) stored in `localStorage` for users who continue as guest.
  - `src/lib/voice.js` — WebRTC ICE server config, 80 m peer eligibility filtering, deterministic offer tie-breaking, and mic error formatting.
  - UI overlays split into `HUD.jsx`, `ChatPanel.jsx`, `DPad.jsx`, `ErrorToast.jsx`, and `ErrorBoundary.jsx`.
  - Socket join sends the app token when signed in; if rejected (`AUTH_INVALID`), the client displays an error toast instead of crashing.
- **Server (`server/`)** — Express 5 + Socket.IO server.
  - `src/db.js` — built-in `node:sqlite` (`app.db`) initialization with WAL mode and schema migration safety.
  - `src/auth.js` — Google ID token verification, SQLite user upsert/profile store, HMAC-SHA256 token signing/verification (`timingSafeEqual`), and per-IP auth rate limiting.
  - `src/store.js` — SQLite-backed room store with legacy `rooms.json` migration and 7-day TTL pruning.
  - `src/server.js` — HTTP/WS server with security headers, `16kb` JSON body limit, `/health`, `/metrics`, `/api/auth/*`, delta sync, and proximity-checked `voiceSignal`.
  - `src/helpers.js` — validation, haversine distance, room caps, rate limits, and `toPublicPlayer`.
  - `src/logger.js` — single-line JSON structured logger with level filtering.

## Scaling Limits & Trade-offs

- **WebRTC mesh voice (~6–8 nearby peers):** Every participant in voice opens a direct peer-to-peer connection to every other participant within 80 m (N×(N-1)/2 streams). This is low-latency and cheap to host, and works well for small groups (**~6–8 peers**). Beyond that, upstream bandwidth and CPU degrade quickly — scaling larger voice crowds requires an SFU (e.g. LiveKit, mediasoup, or Janus).
- **Single-process SQLite & in-memory presence:** `app.db` lives on a single node's disk and connected players live in memory. This works cleanly for a single instance, but horizontal scaling across multiple processes requires Postgres (or similar shared DB) plus a Socket.IO Redis adapter.
- **Guest identity trust model:** Signed-in Google accounts own rooms by verified server-side user `id`. Guest mode remains available using client-supplied `guestId` stored in `localStorage` (stripped from broadcasts), which is suitable for casual guest use rather than high-security access control.
- **O(N) spatial interest scan:** On each throttled move, the server scans connected players for the 5 km visibility radius. Fine for hundreds of concurrent players; thousands would benefit from a spatial grid/geohash index.
- **Rooms broadcast globally:** Room creates/deletes emit the full `roomsUpdate` map (capped at `MAX_TOTAL_ROOMS = 200`); the client filters display to 5 km around the current location.
- The server handles `SIGTERM` and `SIGINT` gracefully, flushing and closing SQLite, Socket.IO, and HTTP connections.
- If place search fails with a 403, check the Mapbox token's scopes in the Mapbox dashboard.
