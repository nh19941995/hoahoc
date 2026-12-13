ALTER TABLE visitor_devices ADD COLUMN rank_user_id TEXT;
CREATE TABLE visitor_scores (
 device_id TEXT PRIMARY KEY,
 answers TEXT NOT NULL,
 modified_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
