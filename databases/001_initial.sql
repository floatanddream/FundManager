PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ledger_accounts (
    user_id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS trades (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES ledger_accounts(user_id) ON DELETE CASCADE,
    fund_code TEXT NOT NULL,
    fund_name TEXT NOT NULL,
    trade_type TEXT NOT NULL CHECK (trade_type IN ('buy', 'sell')),
    trade_date TEXT NOT NULL CHECK (length(trade_date) = 10),
    shares REAL NOT NULL CHECK (shares > 0),
    nav REAL NOT NULL CHECK (nav > 0),
    fee REAL NOT NULL CHECK (fee >= 0),
    idempotency_key TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS trades_user_date_idx ON trades(user_id, trade_date DESC);
CREATE INDEX IF NOT EXISTS trades_user_fund_date_idx ON trades(user_id, fund_code, trade_date);

CREATE TABLE IF NOT EXISTS fund_navs (
    fund_code TEXT NOT NULL,
    nav_date TEXT NOT NULL CHECK (length(nav_date) = 10),
    unit_nav REAL NOT NULL CHECK (unit_nav > 0),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (fund_code, nav_date)
);
