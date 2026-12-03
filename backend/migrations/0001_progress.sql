CREATE TABLE IF NOT EXISTS backups (
  user_id TEXT PRIMARY KEY,
  payload TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  modified_at INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
