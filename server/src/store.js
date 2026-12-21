// server/src/store.js
// SQLite-backed room persistence using node:sqlite (app.db),
// with one-time migration from legacy rooms.json and TTL expiration.

const fs = require('fs');
const path = require('path');
const { DEFAULT_DATA_DIR, DB_FILENAME, openDatabase } = require('./db');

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
    const expiresAt = typeof room.expiresAt === 'number' && Number.isFinite(room.expiresAt)
      ? room.expiresAt
      : room.createdAt + ttlMs;
    if (now >= expiresAt) {
      roomsMap.delete(id);
      pruned += 1;
    }
  }
  return pruned;
}

function rowToRoom(row) {
  return {
    id: row.id,
    name: row.name,
    lat: row.lat,
    lng: row.lng,
    creatorId: row.creator_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

function createRoomStore({
  dataDir = process.env.DATA_DIR || DEFAULT_DATA_DIR,
  db: externalDb = null,
  ttlMs = ROOM_TTL_MS,
  logger = null,
  nowFn = () => Date.now(),
} = {}) {
  const ownsDb = !externalDb;
  const opened = ownsDb ? openDatabase({ dataDir }) : null;
  const db = externalDb || opened.db;
  const filePath = path.join(dataDir, DB_FILENAME);
  const legacyJsonPath = path.join(dataDir, ROOMS_FILENAME);
  let closed = false;

  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO rooms (id, name, lat, lng, creator_id, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const upsertStmt = db.prepare(`
    INSERT OR REPLACE INTO rooms (id, name, lat, lng, creator_id, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const deleteStmt = db.prepare('DELETE FROM rooms WHERE id = ?');
  const deleteExpiredStmt = db.prepare('DELETE FROM rooms WHERE expires_at <= ?');
  const selectAllStmt = db.prepare('SELECT id, name, lat, lng, creator_id, created_at, expires_at FROM rooms');

  function migrateLegacyRoomsJson() {
    if (!fs.existsSync(legacyJsonPath)) return;

    let raw;
    try {
      raw = fs.readFileSync(legacyJsonPath, 'utf8');
    } catch (err) {
      logger?.error('rooms_json_migration_read_failed', { filePath: legacyJsonPath, error: err.message });
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      logger?.error('rooms_json_migration_parse_failed', { filePath: legacyJsonPath, error: err.message });
      return;
    }

    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.rooms)
        ? parsed.rooms
        : [];

    const now = nowFn();
    let migrated = 0;
    let droppedInvalid = 0;
    let droppedExpired = 0;

    db.exec('BEGIN');
    try {
      for (const room of list) {
        if (!isValidStoredRoom(room)) {
          droppedInvalid += 1;
          continue;
        }
        const expiresAt = typeof room.expiresAt === 'number' && Number.isFinite(room.expiresAt)
          ? room.expiresAt
          : room.createdAt + ttlMs;
        if (now >= expiresAt) {
          droppedExpired += 1;
          continue;
        }
        const info = insertStmt.run(
          room.id,
          room.name,
          room.lat,
          room.lng,
          room.creatorId,
          room.createdAt,
          expiresAt
        );
        if (info.changes > 0) migrated += 1;
      }
      db.exec('COMMIT');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      logger?.error('rooms_json_migration_failed', { filePath: legacyJsonPath, error: err.message });
      return;
    }

    const backupPath = `${legacyJsonPath}.migrated`;
    try {
      fs.renameSync(legacyJsonPath, backupPath);
    } catch (err) {
      logger?.warn('rooms_json_backup_rename_failed', { from: legacyJsonPath, to: backupPath, error: err.message });
    }

    logger?.info('rooms_migrated_from_json', {
      migrated,
      droppedExpired,
      droppedInvalid,
      backupPath,
    });
  }

  function load() {
    if (closed) return new Map();
    migrateLegacyRoomsJson();

    const now = nowFn();
    const expiredInfo = deleteExpiredStmt.run(now);
    if (expiredInfo.changes > 0) {
      logger?.info('rooms_pruned_on_load', { droppedExpired: expiredInfo.changes });
    }

    const rows = selectAllStmt.all();
    const rooms = new Map();
    for (const row of rows) {
      const room = rowToRoom(row);
      if (isValidStoredRoom(room)) {
        rooms.set(room.id, room);
      }
    }
    return rooms;
  }

  function saveRoom(room) {
    if (closed) return;
    const expiresAt = typeof room.expiresAt === 'number' && Number.isFinite(room.expiresAt)
      ? room.expiresAt
      : room.createdAt + ttlMs;
    upsertStmt.run(
      room.id,
      room.name,
      room.lat,
      room.lng,
      room.creatorId,
      room.createdAt,
      expiresAt
    );
  }

  function deleteRoom(roomId) {
    if (closed) return;
    deleteStmt.run(roomId);
  }

  function syncMap(roomsMap) {
    if (closed || !roomsMap) return;
    const now = nowFn();
    pruneExpiredRooms(roomsMap, now, ttlMs);

    db.exec('BEGIN');
    try {
      const existingRows = selectAllStmt.all();
      for (const row of existingRows) {
        if (!roomsMap.has(row.id)) {
          deleteStmt.run(row.id);
        }
      }
      for (const room of roomsMap.values()) {
        const expiresAt = typeof room.expiresAt === 'number' && Number.isFinite(room.expiresAt)
          ? room.expiresAt
          : room.createdAt + ttlMs;
        if (now >= expiresAt) {
          roomsMap.delete(room.id);
          deleteStmt.run(room.id);
          continue;
        }
        upsertStmt.run(
          room.id,
          room.name,
          room.lat,
          room.lng,
          room.creatorId,
          room.createdAt,
          expiresAt
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      logger?.error('rooms_sync_failed', { filePath, error: err.message });
      throw err;
    }
  }

  function scheduleSave(roomsMap) {
    // SQLite writes are fast and synchronous; persist immediately for durability.
    syncMap(roomsMap);
  }

  async function flush(roomsMap) {
    syncMap(roomsMap);
  }

  function flushSync(roomsMap) {
    syncMap(roomsMap);
  }

  function pruneExpired(roomsMap) {
    if (closed) return 0;
    const now = nowFn();
    const mapPruned = roomsMap ? pruneExpiredRooms(roomsMap, now, ttlMs) : 0;
    const dbInfo = deleteExpiredStmt.run(now);
    return Math.max(mapPruned, dbInfo.changes);
  }

  function close() {
    if (ownsDb && !closed) {
      closed = true;
      db.close();
    }
  }

  return {
    dataDir,
    filePath,
    db,
    ttlMs,
    load,
    saveRoom,
    deleteRoom,
    scheduleSave,
    flush,
    flushSync,
    pruneExpired,
    close,
  };
}

module.exports = {
  DEFAULT_DATA_DIR,
  DB_FILENAME,
  ROOMS_FILENAME,
  ROOM_TTL_MS,
  DEFAULT_DEBOUNCE_MS,
  isValidStoredRoom,
  pruneExpiredRooms,
  createRoomStore,
};
