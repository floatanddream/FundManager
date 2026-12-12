CREATE TABLE IF NOT EXISTS trade_orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES ledger_accounts(user_id) ON DELETE CASCADE,
    fund_code TEXT NOT NULL,
    fund_name TEXT NOT NULL,
    order_type TEXT NOT NULL CHECK (order_type IN ('buy', 'sell')),
    order_date TEXT NOT NULL CHECK (length(order_date) = 10),
    expected_date TEXT CHECK (expected_date IS NULL OR length(expected_date) = 10),
    amount REAL,
    shares REAL,
    status TEXT NOT NULL CHECK (
        status IN ('pending', 'confirmed', 'awaiting_settlement', 'settled', 'cancelled')
    ),
    trade_id TEXT REFERENCES trades(id),
    idempotency_key TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (user_id, idempotency_key),
    CHECK (
        (order_type = 'buy' AND amount IS NOT NULL AND amount > 0 AND shares IS NULL)
        OR (order_type = 'sell' AND shares IS NOT NULL AND shares > 0 AND amount IS NULL)
    ),
    CHECK (
        (status IN ('pending', 'cancelled') AND trade_id IS NULL)
        OR (status IN ('confirmed', 'awaiting_settlement', 'settled') AND trade_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS trade_orders_user_date_idx ON trade_orders(user_id, order_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS trade_orders_user_fund_status_idx ON trade_orders(user_id, fund_code, status);
