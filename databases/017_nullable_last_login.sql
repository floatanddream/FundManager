CREATE TABLE users_next (
    id TEXT PRIMARY KEY NOT NULL REFERENCES ledger_accounts(user_id),
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    nickname TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_login_at TEXT
);

INSERT INTO users_next(id, username, nickname, password_hash, status, created_at, updated_at, last_login_at)
SELECT id, username, nickname, password_hash, status, created_at, updated_at, last_login_at FROM users;

DROP TABLE users;
ALTER TABLE users_next RENAME TO users;
