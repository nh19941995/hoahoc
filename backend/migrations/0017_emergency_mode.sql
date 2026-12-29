CREATE TABLE emergency_mode (
  id INTEGER PRIMARY KEY CHECK (id=1),
  active_until INTEGER NOT NULL DEFAULT 0
);
INSERT INTO emergency_mode(id,active_until) VALUES (1,0);
CREATE TABLE emergency_exempt (
  user_id TEXT PRIMARY KEY REFERENCES profiles(user_id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
