-- When usage last reached the automatic threshold. At most one automatic switch per UTC day.
ALTER TABLE emergency_mode ADD COLUMN auto_at INTEGER NOT NULL DEFAULT 0;
