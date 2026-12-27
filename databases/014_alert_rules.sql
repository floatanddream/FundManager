CREATE TABLE IF NOT EXISTS alert_rules (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES ledger_accounts(user_id) ON DELETE CASCADE,
    fund_code TEXT NOT NULL,
    condition TEXT NOT NULL CHECK (condition IN (
        'navBelow', 'navAbove', 'dailyDrop', 'dailyRise', 'relativeDrop', 'relativeRise', 'holdingLoss'
    )),
    threshold REAL NOT NULL CHECK (threshold > 0),
    frequency TEXT NOT NULL CHECK (frequency IN ('once', 'daily', 'eachCrossing')),
    enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
    baseline_nav REAL,
    baseline_at TEXT,
    effective_after TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (
        (condition IN ('relativeDrop', 'relativeRise') AND baseline_nav IS NOT NULL AND baseline_nav > 0 AND baseline_at IS NOT NULL)
        OR (condition NOT IN ('relativeDrop', 'relativeRise') AND baseline_nav IS NULL AND baseline_at IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS alert_rules_user_fund_idx ON alert_rules(user_id, fund_code);
