CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0,
  display_name TEXT NOT NULL DEFAULT '',
  blocked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO profiles(user_id,email,created_at)
  SELECT user_id,MAX(email),0 FROM sessions GROUP BY user_id;
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('message','report','reply')),
  body TEXT NOT NULL,
  question_id TEXT,
  parent_id INTEGER,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_owner ON feedback(owner_id,id);
CREATE INDEX IF NOT EXISTS feedback_parent ON feedback(parent_id,id);
CREATE TABLE IF NOT EXISTS question_catalog (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  question TEXT NOT NULL,
  options TEXT NOT NULL,
  answer TEXT NOT NULL
);
