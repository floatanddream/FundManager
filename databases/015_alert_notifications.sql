CREATE TABLE IF NOT EXISTS alert_rule_states (
    user_id TEXT NOT NULL REFERENCES ledger_accounts(user_id) ON DELETE CASCADE,
    rule_id TEXT NOT NULL REFERENCES alert_rules(id) ON DELETE CASCADE,
    last_event_at TEXT NOT NULL,
    is_matched INTEGER NOT NULL CHECK (is_matched IN (0, 1)),
    last_triggered_at TEXT,
    last_triggered_date TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, rule_id)
);

-- 规则删除后仍需查看触发时的依据，消息只跟随账本删除。
CREATE TABLE IF NOT EXISTS alert_notifications (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES ledger_accounts(user_id) ON DELETE CASCADE,
    rule_id TEXT NOT NULL,
    fund_code TEXT NOT NULL,
    fund_name TEXT NOT NULL,
    condition TEXT NOT NULL,
    frequency TEXT NOT NULL,
    threshold REAL NOT NULL,
    actual_value REAL NOT NULL,
    baseline_value REAL,
    source TEXT NOT NULL CHECK (source IN ('estimate', 'confirmed')),
    market_time TEXT NOT NULL,
    triggered_at TEXT NOT NULL,
    read_at TEXT,
    snapshot TEXT NOT NULL,
    UNIQUE (user_id, rule_id, source, market_time)
);

CREATE INDEX IF NOT EXISTS alert_history_idx ON alert_notifications(user_id, triggered_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS alert_history_fund_idx ON alert_notifications(user_id, fund_code, triggered_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS alert_unread_idx ON alert_notifications(user_id, triggered_at DESC, id DESC) WHERE read_at IS NULL;
