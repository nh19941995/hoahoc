ALTER TABLE backups ADD COLUMN next_expiry INTEGER DEFAULT 0;
ALTER TABLE visitor_scores ADD COLUMN next_expiry INTEGER DEFAULT 0;
ALTER TABLE visitor_scores ADD COLUMN retention TEXT NOT NULL DEFAULT '{}';
CREATE INDEX backup_expiry ON backups(next_expiry);
CREATE INDEX guest_expiry ON visitor_scores(next_expiry);
