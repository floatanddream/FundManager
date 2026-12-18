CREATE TABLE IF NOT EXISTS fund_profiles (
    fund_code TEXT PRIMARY KEY CHECK (length(fund_code) = 6),
    full_name TEXT,
    company TEXT,
    managers TEXT,
    established_on TEXT,
    net_assets_yi REAL,
    report_date TEXT,
    benchmark TEXT,
    risk_label TEXT,
    trading_status TEXT,
    profile_updated_at TEXT,
    status_updated_at TEXT,
    CHECK ((net_assets_yi IS NULL) = (report_date IS NULL))
);
