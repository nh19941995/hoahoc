ALTER TABLE profiles ADD COLUMN username TEXT COLLATE NOCASE;
CREATE UNIQUE INDEX profiles_username ON profiles(username) WHERE username IS NOT NULL;
ALTER TABLE sessions ADD COLUMN last_seen INTEGER NOT NULL DEFAULT 0;
CREATE INDEX sessions_presence ON sessions(user_id,last_seen,expires_at);
CREATE TABLE friendships (
 user_low TEXT NOT NULL REFERENCES profiles(user_id),
 user_high TEXT NOT NULL REFERENCES profiles(user_id),
 requested_by TEXT NOT NULL REFERENCES profiles(user_id),
 status TEXT NOT NULL CHECK(status IN ('pending','accepted')),
 created_at INTEGER NOT NULL,
 PRIMARY KEY(user_low,user_high),
 CHECK(user_low<>user_high),
 CHECK(requested_by=user_low OR requested_by=user_high)
);
CREATE INDEX friendships_high ON friendships(user_high,status);
CREATE TABLE friend_request_limits (
 user_id TEXT NOT NULL REFERENCES profiles(user_id),
 day TEXT NOT NULL,
 attempts INTEGER NOT NULL,
 PRIMARY KEY(user_id,day)
);
