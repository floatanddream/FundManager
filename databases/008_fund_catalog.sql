CREATE TABLE IF NOT EXISTS funds (
    fund_code TEXT PRIMARY KEY CHECK (length(fund_code) = 6),
    fund_name TEXT NOT NULL,
    fund_type TEXT,
    pinyin TEXT,
    pinyin_abbr TEXT,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS funds_name_idx ON funds(fund_name);
CREATE INDEX IF NOT EXISTS funds_type_name_idx ON funds(fund_type, fund_name);

CREATE TABLE IF NOT EXISTS fund_latest_quotes (
    fund_code TEXT PRIMARY KEY CHECK (length(fund_code) = 6),
    nav_date TEXT NOT NULL CHECK (length(nav_date) = 10),
    unit_nav REAL NOT NULL CHECK (unit_nav > 0),
    cumulative_nav REAL CHECK (cumulative_nav IS NULL OR cumulative_nav > 0),
    daily_change_percent REAL,
    source TEXT NOT NULL CHECK (source IN ('open', 'exchange', 'ranking')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS fund_latest_quotes_date_idx ON fund_latest_quotes(nav_date DESC);
CREATE INDEX IF NOT EXISTS fund_latest_quotes_change_idx ON fund_latest_quotes(daily_change_percent);

CREATE TABLE IF NOT EXISTS fund_tags (
    tag_code TEXT PRIMARY KEY,
    tag_name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('industry', 'concept')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS fund_tags_category_name_idx ON fund_tags(category, tag_name);

CREATE TABLE IF NOT EXISTS fund_tag_relations (
    tag_code TEXT NOT NULL REFERENCES fund_tags(tag_code) ON DELETE CASCADE,
    fund_code TEXT NOT NULL CHECK (length(fund_code) = 6),
    PRIMARY KEY (tag_code, fund_code)
);

CREATE INDEX IF NOT EXISTS fund_tag_relations_fund_idx ON fund_tag_relations(fund_code, tag_code);

CREATE TABLE IF NOT EXISTS fund_sync_states (
    task_key TEXT PRIMARY KEY,
    last_success_at TEXT,
    last_attempt_at TEXT,
    retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
    next_retry_at TEXT,
    last_error TEXT,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
