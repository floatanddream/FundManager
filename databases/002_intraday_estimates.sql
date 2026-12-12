CREATE TABLE IF NOT EXISTS fund_intraday_estimates (
    fund_code TEXT NOT NULL,
    trade_date TEXT NOT NULL CHECK (length(trade_date) = 10),
    estimated_at TEXT NOT NULL CHECK (length(estimated_at) = 24),
    unit_nav REAL NOT NULL CHECK (unit_nav > 0),
    change_percent REAL NOT NULL,
    PRIMARY KEY (fund_code, trade_date, estimated_at)
);
