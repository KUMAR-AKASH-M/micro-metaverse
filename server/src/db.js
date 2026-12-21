// server/src/db.js
// Built-in node:sqlite database initialization (no external dependencies).

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILENAME = 'app.db';

function migrateLegacyUsersTable(db) {
  const columns = db.prepare('PRAGMA table_info(users)').all();
  if (!columns || columns.length === 0) return;

  const colNames = new Set(columns.map((c) => c.name));
  const hasGoogleSub = colNames.has('google_sub');
  const hasPicture = colNames.has('picture');
  const hasPasswordHash = colNames.has('password_hash');

  if (hasGoogleSub && hasPicture && !hasPasswordHash) return;

  // Migrate an earlier email/password schema (if present from partial work)
  // to the Google-only users schema without losing existing rows.
  db.exec('BEGIN');
  try {
    db.exec(`
      CREATE TABLE users_new (
        id TEXT PRIMARY KEY,
        google_sub TEXT UNIQUE,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        emoji TEXT NOT NULL,
        picture TEXT,
        created_at INTEGER NOT NULL
      );
    `);

    const subExpr = hasGoogleSub ? 'google_sub' : 'NULL';
    const picExpr = hasPicture ? 'picture' : 'NULL';
    db.exec(`
      INSERT OR IGNORE INTO users_new (id, google_sub, email, name, emoji, picture, created_at)
      SELECT id, ${subExpr}, email, name, emoji, ${picExpr}, created_at
      FROM users;
    `);

    db.exec('DROP TABLE users;');
    db.exec('ALTER TABLE users_new RENAME TO users;');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users (google_sub);');
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  }
}

function openDatabase({
  dataDir = process.env.DATA_DIR || DEFAULT_DATA_DIR,
  dbPath = null,
} = {}) {
  const resolvedPath = dbPath || path.join(dataDir, DB_FILENAME);
  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      google_sub TEXT UNIQUE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      emoji TEXT NOT NULL,
      picture TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      creator_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_rooms_expires_at ON rooms (expires_at);
  `);

  migrateLegacyUsersTable(db);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users (google_sub);');

  return { db, dbPath: resolvedPath, dataDir: path.dirname(resolvedPath) };
}

module.exports = {
  DEFAULT_DATA_DIR,
  DB_FILENAME,
  openDatabase,
};
