CREATE TABLE IF NOT EXISTS fund_asset_allocations (
    fund_code TEXT NOT NULL,
    report_date TEXT NOT NULL,
    stock REAL NOT NULL,
    bond REAL NOT NULL,
    cash REAL NOT NULL,
    PRIMARY KEY (fund_code, report_date)
);

CREATE TABLE IF NOT EXISTS stock_industries (
    stock_code TEXT NOT NULL,
    report_date TEXT NOT NULL,
    industry_name TEXT NOT NULL,
    PRIMARY KEY (stock_code, report_date)
);

CREATE TABLE IF NOT EXISTS fund_stock_holdings (
    fund_code TEXT NOT NULL,
    report_date TEXT NOT NULL,
    stock_code TEXT NOT NULL,
    stock_name TEXT NOT NULL,
    weight REAL NOT NULL CHECK (weight > 0 AND weight <= 100),
    full_report INTEGER NOT NULL CHECK (full_report IN (0, 1)),
    PRIMARY KEY (fund_code, report_date, stock_code)
);
