import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });

export const db = new Database(config.dbPath);
db.pragma("journal_mode = WAL");

// Single table, JSON-blob style: the whole upstream response body is stored
// as-is in `body` so what we serve back is byte-identical to the original.
db.exec(`
  CREATE TABLE IF NOT EXISTS cache (
    cache_key   TEXT PRIMARY KEY,
    method      TEXT NOT NULL,
    path        TEXT NOT NULL,
    status_code INTEGER NOT NULL,
    body        TEXT NOT NULL,       -- JSON blob, verbatim upstream payload
    content_type TEXT NOT NULL DEFAULT 'application/json',
    created_at  INTEGER NOT NULL,
    expires_at  INTEGER NOT NULL     -- unix ms; 0 means "never expires" until purged
  );

  CREATE INDEX IF NOT EXISTS idx_cache_expires_at ON cache (expires_at);
`);

const stmts = {
  get: db.prepare("SELECT * FROM cache WHERE cache_key = ?"),
  upsert: db.prepare(`
    INSERT INTO cache (cache_key, method, path, status_code, body, content_type, created_at, expires_at)
    VALUES (@cache_key, @method, @path, @status_code, @body, @content_type, @created_at, @expires_at)
    ON CONFLICT(cache_key) DO UPDATE SET
      status_code = excluded.status_code,
      body = excluded.body,
      content_type = excluded.content_type,
      created_at = excluded.created_at,
      expires_at = excluded.expires_at
  `),
  deleteExpired: db.prepare("DELETE FROM cache WHERE expires_at != 0 AND expires_at < ?"),
  deleteAll: db.prepare("DELETE FROM cache"),
  deleteByPrefix: db.prepare("DELETE FROM cache WHERE path LIKE ?"),
  count: db.prepare("SELECT COUNT(*) AS n FROM cache"),
};

export function getCached(cacheKey) {
  const row = stmts.get.get(cacheKey);
  if (!row) return null;
  const isExpired = row.expires_at !== 0 && row.expires_at < Date.now();
  return { ...row, isExpired };
}

export function setCached({ cacheKey, method, path: reqPath, statusCode, body, contentType, ttlSeconds }) {
  const now = Date.now();
  stmts.upsert.run({
    cache_key: cacheKey,
    method,
    path: reqPath,
    status_code: statusCode,
    body,
    content_type: contentType || "application/json",
    created_at: now,
    expires_at: ttlSeconds > 0 ? now + ttlSeconds * 1000 : 0,
  });
}

export function purgeExpired() {
  return stmts.deleteExpired.run(Date.now()).changes;
}

export function purgeAll() {
  return stmts.deleteAll.run().changes;
}

export function purgeByPrefix(prefix) {
  return stmts.deleteByPrefix.run(`${prefix}%`).changes;
}

export function cacheCount() {
  return stmts.count.get().n;
}
