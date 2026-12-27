-- Public addresses are independent of Google IDs and HttpOnly device cookies.
CREATE TABLE chat_contacts (
 identity TEXT PRIMARY KEY,
 code TEXT UNIQUE NOT NULL DEFAULT (lower(hex(randomblob(16))))
);
INSERT INTO chat_contacts(identity) SELECT 'u:'||user_id FROM profiles;
INSERT INTO chat_contacts(identity) SELECT 'd:'||id FROM visitor_devices;
CREATE TRIGGER chat_account AFTER INSERT ON profiles BEGIN
 INSERT INTO chat_contacts(identity) VALUES ('u:'||NEW.user_id);
END;
CREATE TRIGGER chat_guest AFTER INSERT ON visitor_devices BEGIN
 INSERT INTO chat_contacts(identity) VALUES ('d:'||NEW.id);
END;
CREATE TRIGGER remove_chat_account AFTER DELETE ON profiles BEGIN
 DELETE FROM chat_contacts WHERE identity='u:'||OLD.user_id;
END;
CREATE TRIGGER remove_chat_guest AFTER DELETE ON visitor_devices BEGIN
 DELETE FROM chat_contacts WHERE identity='d:'||OLD.id;
END;

-- Keep support and peer messages separate, including during rollout.
CREATE TABLE direct_messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 sender TEXT NOT NULL REFERENCES chat_contacts(identity) ON DELETE CASCADE,
 recipient TEXT NOT NULL REFERENCES chat_contacts(identity) ON DELETE CASCADE,
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 created_at INTEGER NOT NULL,
 read_at INTEGER,
 CHECK(sender<>recipient)
);
CREATE INDEX direct_history ON direct_messages(sender,recipient,id);
CREATE INDEX direct_inbox ON direct_messages(recipient,sender,id);
CREATE INDEX direct_unread ON direct_messages(recipient,sender,id) WHERE read_at IS NULL;
CREATE INDEX direct_rate ON direct_messages(sender,created_at);
CREATE INDEX direct_daily ON direct_messages(created_at);
CREATE INDEX direct_pairs ON direct_messages(min(sender,recipient),max(sender,recipient),id);
