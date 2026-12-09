CREATE TABLE IF NOT EXISTS invites(code TEXT PRIMARY KEY, places INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT, business TEXT, gas_safe_no TEXT, salt TEXT, pass_hash TEXT, created TEXT, terms TEXT, invite TEXT);
CREATE TABLE IF NOT EXISTS devices(token_hash TEXT PRIMARY KEY, account INTEGER NOT NULL, label TEXT, letter TEXT, created TEXT, last_seen TEXT, version TEXT);
CREATE TABLE IF NOT EXISTS records(seq INTEGER PRIMARY KEY AUTOINCREMENT, account INTEGER NOT NULL, type TEXT NOT NULL, uid TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, data TEXT, device TEXT, at TEXT, UNIQUE(account,type,uid));
CREATE INDEX IF NOT EXISTS records_pull ON records(account,seq);
CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY AUTOINCREMENT, account INTEGER, type TEXT, uid TEXT, deleted INTEGER, data TEXT, saved TEXT);
CREATE INDEX IF NOT EXISTS history_rec ON history(account,type,uid);
CREATE TABLE IF NOT EXISTS logs(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, account INTEGER, kind TEXT, message TEXT, detail TEXT, version TEXT, platform TEXT);
CREATE TABLE IF NOT EXISTS tries(k TEXT PRIMARY KEY, n INTEGER, since INTEGER);
-- invite keys, one per person, for any app. The old shared "invites" code is no longer read.
CREATE TABLE IF NOT EXISTS apps(id TEXT PRIMARY KEY, name TEXT NOT NULL, link TEXT NOT NULL, guide TEXT, prefix TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS keys(code TEXT PRIMARY KEY, app TEXT NOT NULL, person TEXT NOT NULL, created TEXT NOT NULL, claimed TEXT, account INTEGER, devices INTEGER NOT NULL DEFAULT 0, revoked INTEGER NOT NULL DEFAULT 0, last_seen TEXT);
CREATE INDEX IF NOT EXISTS keys_account ON keys(account);
CREATE TABLE IF NOT EXISTS passes(token_hash TEXT PRIMARY KEY, code TEXT NOT NULL, created TEXT);
-- certificate prefixes, one business each. Kept even if the account is deleted, so numbers are never repeated.
CREATE TABLE IF NOT EXISTS prefixes(prefix TEXT PRIMARY KEY, owner TEXT NOT NULL, created TEXT);
