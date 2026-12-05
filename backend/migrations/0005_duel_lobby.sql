-- Preserve the charged fee and payout of all existing rooms.
ALTER TABLE duels ADD COLUMN rules_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE duels ADD COLUMN stake INTEGER NOT NULL DEFAULT 0 CHECK(stake>=0);
ALTER TABLE duels ADD COLUMN entry_cost INTEGER NOT NULL DEFAULT 5 CHECK(entry_cost>0);
ALTER TABLE duels ADD COLUMN win_payout INTEGER NOT NULL DEFAULT 7 CHECK(win_payout>0);
ALTER TABLE duels ADD COLUMN password_salt TEXT;
ALTER TABLE duels ADD COLUMN password_hash TEXT;
CREATE INDEX duels_lobby ON duels(status,rules_version,expires_at,created_at);
CREATE TABLE duel_join_attempts (
 user_id TEXT PRIMARY KEY,
 bucket INTEGER NOT NULL,
 attempts INTEGER NOT NULL
);
DROP TRIGGER duel_create;
DROP TRIGGER duel_join;
DROP TRIGGER duel_complete;
CREATE TRIGGER duel_create AFTER INSERT ON duels BEGIN
 INSERT INTO duel_seats VALUES (NEW.host_id,NEW.code);
 INSERT INTO coin_ledger VALUES ('entry:'||NEW.code||':'||NEW.host_id,NEW.host_id,-NEW.entry_cost,'entry',NEW.created_at);
END;
CREATE TRIGGER duel_join AFTER UPDATE OF guest_id ON duels WHEN OLD.guest_id IS NULL AND NEW.guest_id IS NOT NULL BEGIN
 INSERT INTO duel_seats VALUES (NEW.guest_id,NEW.code);
 INSERT INTO coin_ledger VALUES ('entry:'||NEW.code||':'||NEW.guest_id,NEW.guest_id,-NEW.entry_cost,'entry',NEW.started_at);
END;
CREATE TRIGGER duel_complete AFTER UPDATE OF status ON duels WHEN OLD.status IN ('waiting','active') AND NEW.status IN ('finished','cancelled') BEGIN
 DELETE FROM duel_seats WHERE code=NEW.code;
 INSERT INTO coin_ledger(event_id,user_id,delta,reason,created_at)
 SELECT 'prize:'||NEW.code,NEW.winner_id,NEW.win_payout,'win',NEW.completed_at WHERE NEW.winner_id IS NOT NULL;
 INSERT INTO coin_ledger(event_id,user_id,delta,reason,created_at)
 SELECT 'refund:'||NEW.code||':'||NEW.host_id,NEW.host_id,NEW.entry_cost,'refund',NEW.completed_at WHERE NEW.status='cancelled' OR NEW.result IN ('draw','void');
 INSERT INTO coin_ledger(event_id,user_id,delta,reason,created_at)
 SELECT 'refund:'||NEW.code||':'||NEW.guest_id,NEW.guest_id,NEW.entry_cost,'refund',NEW.completed_at WHERE NEW.guest_id IS NOT NULL AND (NEW.status='cancelled' OR NEW.result IN ('draw','void'));
END;
