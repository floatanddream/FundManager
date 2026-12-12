CREATE TABLE IF NOT EXISTS fund_industry_allocations (
    fund_code TEXT NOT NULL CHECK (length(fund_code) = 6),
    report_date TEXT NOT NULL CHECK (length(report_date) = 10),
    industry_name TEXT NOT NULL,
    weight REAL NOT NULL CHECK (weight > 0 AND weight <= 100),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (fund_code, report_date, industry_name)
);

CREATE INDEX IF NOT EXISTS fund_industry_allocations_date_idx
    ON fund_industry_allocations(fund_code, report_date DESC);
