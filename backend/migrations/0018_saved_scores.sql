-- Saved totals keep the leaderboard from expanding every learner's answers.
-- Both tables are caches: a missing row is recalculated by backend/scores.mjs.
-- Triggers drop outdated rows, whichever release or tool wrote the data.
CREATE TABLE learner_scores (
 identity TEXT PRIMARY KEY,
 counts TEXT NOT NULL,
 answered INTEGER NOT NULL,
 correct INTEGER NOT NULL,
 expired TEXT
) WITHOUT ROWID;
CREATE TABLE subject_totals (
 subject TEXT PRIMARY KEY,
 total INTEGER NOT NULL,
 slug TEXT NOT NULL
) WITHOUT ROWID;

CREATE TRIGGER account_score_added AFTER INSERT ON backups BEGIN
 DELETE FROM learner_scores WHERE identity='u:'||NEW.user_id;
END;
CREATE TRIGGER account_score_changed AFTER UPDATE OF payload ON backups WHEN OLD.payload IS NOT NEW.payload BEGIN
 DELETE FROM learner_scores WHERE identity='u:'||NEW.user_id;
END;
CREATE TRIGGER account_score_removed AFTER DELETE ON backups BEGIN
 DELETE FROM learner_scores WHERE identity='u:'||OLD.user_id;
END;
CREATE TRIGGER guest_score_added AFTER INSERT ON visitor_scores BEGIN
 DELETE FROM learner_scores WHERE identity='d:'||NEW.device_id;
END;
CREATE TRIGGER guest_score_changed AFTER UPDATE OF answers,retention ON visitor_scores
WHEN OLD.answers IS NOT NEW.answers OR json_extract(OLD.retention,'$.expired') IS NOT json_extract(NEW.retention,'$.expired') BEGIN
 DELETE FROM learner_scores WHERE identity='d:'||NEW.device_id;
END;
CREATE TRIGGER guest_score_removed AFTER DELETE ON visitor_scores BEGIN
 DELETE FROM learner_scores WHERE identity='d:'||OLD.device_id;
END;

-- Editing only a question's text, options or answer does not change any total.
CREATE TRIGGER catalog_added AFTER INSERT ON question_catalog BEGIN
 DELETE FROM learner_scores;
 DELETE FROM subject_totals;
END;
CREATE TRIGGER catalog_changed AFTER UPDATE OF id,subject ON question_catalog BEGIN
 DELETE FROM learner_scores;
 DELETE FROM subject_totals;
END;
CREATE TRIGGER catalog_removed AFTER DELETE ON question_catalog BEGIN
 DELETE FROM learner_scores;
 DELETE FROM subject_totals;
END;
