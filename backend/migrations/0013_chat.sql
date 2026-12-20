CREATE TABLE IF NOT EXISTS chat_messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 thread TEXT NOT NULL,
 from_admin INTEGER NOT NULL CHECK(from_admin IN (0,1)),
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 created_at INTEGER NOT NULL,
 read_at INTEGER
);
CREATE INDEX IF NOT EXISTS chat_history ON chat_messages(thread,id);
CREATE INDEX IF NOT EXISTS chat_unread ON chat_messages(from_admin,thread,id) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS chat_sender_time ON chat_messages(thread,from_admin,created_at);
CREATE INDEX IF NOT EXISTS chat_daily ON chat_messages(created_at);
