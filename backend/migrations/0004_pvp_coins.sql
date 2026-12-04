ALTER TABLE profiles ADD COLUMN avatar_id TEXT NOT NULL DEFAULT 'default';
CREATE TABLE wallets (
 user_id TEXT PRIMARY KEY REFERENCES profiles(user_id),
 coins INTEGER NOT NULL DEFAULT 0 CHECK(coins>=0),
 streak INTEGER NOT NULL DEFAULT 0,
 last_day TEXT
);
CREATE TABLE coin_ledger (
 event_id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES wallets(user_id),
 delta INTEGER NOT NULL CHECK(delta<>0),
 reason TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX coin_ledger_user ON coin_ledger(user_id,created_at);
CREATE TRIGGER coin_ledger_apply AFTER INSERT ON coin_ledger BEGIN
 UPDATE wallets SET coins=coins+NEW.delta WHERE user_id=NEW.user_id AND coins+NEW.delta>=0;
 SELECT CASE WHEN changes()=0 THEN RAISE(ABORT,'INSUFFICIENT_COINS') END;
END;
CREATE TABLE study_days (
 user_id TEXT NOT NULL REFERENCES wallets(user_id),
 day TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,day)
);
CREATE TRIGGER study_day_reward AFTER INSERT ON study_days BEGIN
 UPDATE wallets SET streak=CASE WHEN date(last_day,'+1 day')=NEW.day THEN streak+1 ELSE 1 END,last_day=NEW.day WHERE user_id=NEW.user_id;
 INSERT INTO coin_ledger(event_id,user_id,delta,reason,created_at)
 SELECT 'study:'||NEW.user_id||':'||NEW.day,NEW.user_id,2+CASE WHEN streak%7=0 THEN 5 ELSE 0 END,'study',NEW.created_at FROM wallets WHERE user_id=NEW.user_id;
END;
CREATE TABLE avatar_catalog(id TEXT PRIMARY KEY,price INTEGER NOT NULL CHECK(price>0));
INSERT INTO avatar_catalog VALUES ('sprout',50),('nebula',100),('phoenix',1000),('dragon',5000);
CREATE TABLE owned_avatars (
 user_id TEXT NOT NULL REFERENCES wallets(user_id),
 avatar_id TEXT NOT NULL REFERENCES avatar_catalog(id),
 purchased_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,avatar_id)
);
CREATE TRIGGER avatar_charge AFTER INSERT ON owned_avatars BEGIN
 INSERT INTO coin_ledger(event_id,user_id,delta,reason,created_at)
 SELECT 'avatar:'||NEW.user_id||':'||NEW.avatar_id,NEW.user_id,-price,'avatar',NEW.purchased_at FROM avatar_catalog WHERE id=NEW.avatar_id;
END;
CREATE TABLE duels (
 code TEXT PRIMARY KEY,
 host_id TEXT NOT NULL REFERENCES profiles(user_id),
 guest_id TEXT REFERENCES profiles(user_id),
 subject TEXT NOT NULL,
 questions TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','active','finished','cancelled')),
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 started_at INTEGER,
 deadline INTEGER,
 host_answers TEXT,
 guest_answers TEXT,
 host_score INTEGER,
 guest_score INTEGER,
 winner_id TEXT,
 result TEXT,
 completed_at INTEGER,
 CHECK(guest_id IS NULL OR host_id<>guest_id)
);
CREATE INDEX duels_host ON duels(host_id,created_at);
CREATE INDEX duels_guest ON duels(guest_id,created_at);
CREATE TABLE duel_seats (
 user_id TEXT PRIMARY KEY,
 code TEXT NOT NULL REFERENCES duels(code)
);
CREATE TRIGGER duel_create AFTER INSERT ON duels BEGIN
 INSERT INTO duel_seats VALUES (NEW.host_id,NEW.code);
 INSERT INTO coin_ledger VALUES ('entry:'||NEW.code||':'||NEW.host_id,NEW.host_id,-5,'entry',NEW.created_at);
END;
CREATE TRIGGER duel_join AFTER UPDATE OF guest_id ON duels WHEN OLD.guest_id IS NULL AND NEW.guest_id IS NOT NULL BEGIN
 INSERT INTO duel_seats VALUES (NEW.guest_id,NEW.code);
 INSERT INTO coin_ledger VALUES ('entry:'||NEW.code||':'||NEW.guest_id,NEW.guest_id,-5,'entry',NEW.started_at);
END;
CREATE TRIGGER duel_complete AFTER UPDATE OF status ON duels WHEN OLD.status IN ('waiting','active') AND NEW.status IN ('finished','cancelled') BEGIN
 DELETE FROM duel_seats WHERE code=NEW.code;
 INSERT INTO coin_ledger(event_id,user_id,delta,reason,created_at)
 SELECT 'prize:'||NEW.code,NEW.winner_id,7,'win',NEW.completed_at WHERE NEW.winner_id IS NOT NULL;
 INSERT INTO coin_ledger(event_id,user_id,delta,reason,created_at)
 SELECT 'refund:'||NEW.code||':'||NEW.host_id,NEW.host_id,5,'refund',NEW.completed_at WHERE NEW.status='cancelled' OR NEW.result IN ('draw','void');
 INSERT INTO coin_ledger(event_id,user_id,delta,reason,created_at)
 SELECT 'refund:'||NEW.code||':'||NEW.guest_id,NEW.guest_id,5,'refund',NEW.completed_at WHERE NEW.guest_id IS NOT NULL AND (NEW.status='cancelled' OR NEW.result IN ('draw','void'));
END;
