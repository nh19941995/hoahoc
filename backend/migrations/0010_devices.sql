CREATE TABLE visitor_devices (
 id TEXT PRIMARY KEY,
 hostname TEXT NOT NULL,
 kind TEXT NOT NULL,
 browser TEXT NOT NULL,
 os TEXT NOT NULL,
 first_seen INTEGER NOT NULL,
 last_seen INTEGER NOT NULL,
 visits INTEGER NOT NULL DEFAULT 1,
 user_id TEXT
);
CREATE INDEX visitor_devices_seen ON visitor_devices(last_seen DESC);
CREATE INDEX visitor_devices_created ON visitor_devices(first_seen);
