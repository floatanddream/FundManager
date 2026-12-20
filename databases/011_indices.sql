CREATE TABLE IF NOT EXISTS market_indices (
    index_code TEXT NOT NULL,
    trade_date TEXT NOT NULL,
    close REAL NOT NULL CHECK (close > 0),
    PRIMARY KEY (index_code, trade_date)
);
