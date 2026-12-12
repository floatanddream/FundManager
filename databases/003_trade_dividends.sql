CREATE TABLE trades_with_dividends (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES ledger_accounts(user_id) ON DELETE CASCADE,
    fund_code TEXT NOT NULL,
    fund_name TEXT NOT NULL,
    trade_type TEXT NOT NULL CHECK (
        trade_type IN ('buy', 'sell', 'cash_dividend', 'dividend_reinvestment')
    ),
    trade_date TEXT NOT NULL CHECK (length(trade_date) = 10),
    shares REAL,
    nav REAL,
    fee REAL,
    dividend_amount REAL,
    idempotency_key TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (user_id, idempotency_key),
    CHECK (
        (trade_type IN ('buy', 'sell') AND shares IS NOT NULL AND shares > 0
            AND nav IS NOT NULL AND nav > 0 AND fee IS NOT NULL AND fee >= 0
            AND dividend_amount IS NULL)
        OR (trade_type = 'cash_dividend' AND shares IS NULL AND nav IS NULL AND fee IS NULL
            AND dividend_amount IS NOT NULL AND dividend_amount > 0)
        OR (trade_type = 'dividend_reinvestment' AND shares IS NOT NULL AND shares > 0
            AND nav IS NULL AND fee IS NULL AND dividend_amount IS NOT NULL AND dividend_amount > 0)
    )
);

INSERT INTO trades_with_dividends (
    id, user_id, fund_code, fund_name, trade_type, trade_date,
    shares, nav, fee, idempotency_key, created_at
)
SELECT id, user_id, fund_code, fund_name, trade_type, trade_date,
       shares, nav, fee, idempotency_key, created_at
FROM trades
ORDER BY rowid;

DROP TABLE trades;
ALTER TABLE trades_with_dividends RENAME TO trades;

CREATE INDEX trades_user_date_idx ON trades(user_id, trade_date DESC);
CREATE INDEX trades_user_fund_date_idx ON trades(user_id, fund_code, trade_date);
