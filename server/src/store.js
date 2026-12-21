// server/src/store.js
// Disk-backed JSON room persistence with atomic writes (tmp + rename),
// debounced saves, and TTL expiration.

const fs = require('fs');
const path = require('path');

const DEFAULT_DATA_DIR = path.join(__dirname, '..', 'data');
const ROOMS_FILENAME = 'rooms.json';
const ROOM_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const DEFAULT_DEBOUNCE_MS = 250;

function isValidStoredRoom(room) {
  return (
    room !== null &&
    typeof room === 'object' &&
    typeof room.id === 'string' &&
    room.id.length > 0 &&
    typeof room.name === 'string' &&
    room.name.length > 0 &&
    typeof room.lat === 'number' &&
    Number.isFinite(room.lat) &&
    room.lat >= -90 &&
    room.lat <= 90 &&
    typeof room.lng === 'number' &&
    Number.isFinite(room.lng) &&
    room.lng >= -180 &&
    room.lng <= 180 &&
    typeof room.creatorId === 'string' &&
    room.creatorId.length > 0 &&
    typeof room.createdAt === 'number' &&
    Number.isFinite(room.createdAt)
  );
}

function pruneExpiredRooms(roomsMap, now = Date.now(), ttlMs = ROOM_TTL_MS) {
  let pruned = 0;
  for (const [id, room] of roomsMap.entries()) {
    if (now - room.createdAt >= ttlMs) {
      roomsMap.delete(id);
      pruned += 1;
    }
  }
  return pruned;
}

function createRoomStore({
  dataDir = process.env.DATA_DIR || DEFAULT_DATA_DIR,
  debounceMs = DEFAULT_DEBOUNCE_MS,
  ttlMs = ROOM_TTL_MS,
  logger = null,
  nowFn = () => Date.now(),
} = {}) {
  const filePath = path.join(dataDir, ROOMS_FILENAME);
  let saveTimer = null;
  let pendingWrite = null;
  let dirty = false;

  function ensureDirSync() {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  function serializeRooms(roomsMap) {
    return JSON.stringify(
      {
        version: 1,
        savedAt: nowFn(),
        rooms: Array.from(roomsMap.values()),
      },
      null,
      2
    );
  }

  function makeTempPath() {
    const rand = Math.random().toString(36).slice(2, 10);
    return `${filePath}.${process.pid}.${nowFn()}.${rand}.tmp`;
  }

  function load() {
    const rooms = new Map();
    let raw;
    try {
      raw = fs.readFileSync(filePath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') {
        return rooms;
      }
      logger?.error('rooms_load_failed', { filePath, error: err.message });
      return rooms;
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      logger?.error('rooms_parse_failed', { filePath, error: err.message });
      return rooms;
    }

    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.rooms)
        ? parsed.rooms
        : [];

    const now = nowFn();
    let droppedInvalid = 0;
    let droppedExpired = 0;

    for (const room of list) {
      if (!isValidStoredRoom(room)) {
        droppedInvalid += 1;
        continue;
      }
      if (now - room.createdAt >= ttlMs) {
        droppedExpired += 1;
        continue;
      }
      rooms.set(room.id, {
        id: room.id,
        name: room.name,
        lat: room.lat,
        lng: room.lng,
        creatorId: room.creatorId,
        createdAt: room.createdAt,
      });
    }

    if (droppedInvalid > 0 || droppedExpired > 0) {
      logger?.info('rooms_pruned_on_load', {
        loaded: rooms.size,
        droppedExpired,
        droppedInvalid,
      });
    }
    return rooms;
  }

  async function writeAtomic(roomsMap) {
    await fs.promises.mkdir(dataDir, { recursive: true });
    pruneExpiredRooms(roomsMap, nowFn(), ttlMs);
    const tmpPath = makeTempPath();
    const payload = serializeRooms(roomsMap);
    try {
      await fs.promises.writeFile(tmpPath, payload, 'utf8');
      await fs.promises.rename(tmpPath, filePath);
    } catch (err) {
      try {
        await fs.promises.unlink(tmpPath);
      } catch {
        // Ignore cleanup failure
      }
      throw err;
    }
  }

  function writeAtomicSync(roomsMap) {
    ensureDirSync();
    pruneExpiredRooms(roomsMap, nowFn(), ttlMs);
    const tmpPath = makeTempPath();
    const payload = serializeRooms(roomsMap);
    try {
      fs.writeFileSync(tmpPath, payload, 'utf8');
      fs.renameSync(tmpPath, filePath);
    } catch (err) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure
      }
      throw err;
    }
  }

  function cancelTimer() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
  }

  function scheduleSave(roomsMap) {
    dirty = true;
    cancelTimer();
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (!dirty) return;
      dirty = false;
      pendingWrite = writeAtomic(roomsMap)
        .then(() => {
          logger?.debug('rooms_saved', { count: roomsMap.size, filePath });
        })
        .catch((err) => {
          dirty = true;
          logger?.error('rooms_save_failed', { filePath, error: err.message });
        })
        .finally(() => {
          pendingWrite = null;
        });
    }, debounceMs);
    if (typeof saveTimer.unref === 'function') saveTimer.unref();
  }

  async function flush(roomsMap) {
    cancelTimer();
    if (pendingWrite) {
      try {
        await pendingWrite;
      } catch {
        // Will retry below if dirty
      }
    }
    if (!dirty) return;
    dirty = false;
    try {
      await writeAtomic(roomsMap);
      logger?.debug('rooms_flushed', { count: roomsMap.size, filePath });
    } catch (err) {
      dirty = true;
      logger?.error('rooms_flush_failed', { filePath, error: err.message });
      throw err;
    }
  }

  function flushSync(roomsMap) {
    cancelTimer();
    if (!dirty) return;
    dirty = false;
    try {
      writeAtomicSync(roomsMap);
      logger?.debug('rooms_flushed_sync', { count: roomsMap.size, filePath });
    } catch (err) {
      dirty = true;
      logger?.error('rooms_flush_sync_failed', { filePath, error: err.message });
      throw err;
    }
  }

  return {
    dataDir,
    filePath,
    ttlMs,
    load,
    scheduleSave,
    flush,
    flushSync,
    pruneExpired: (roomsMap) => pruneExpiredRooms(roomsMap, nowFn(), ttlMs),
  };
}

module.exports = {
  DEFAULT_DATA_DIR,
  ROOMS_FILENAME,
  ROOM_TTL_MS,
  DEFAULT_DEBOUNCE_MS,
  isValidStoredRoom,
  pruneExpiredRooms,
  createRoomStore,
};
