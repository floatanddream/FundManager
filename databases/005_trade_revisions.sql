ALTER TABLE trades ADD COLUMN voided INTEGER NOT NULL DEFAULT 0 CHECK (voided IN (0, 1));
ALTER TABLE trades ADD COLUMN version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0);

CREATE TABLE trade_revisions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES ledger_accounts(user_id) ON DELETE CASCADE,
    trade_id TEXT NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN ('edit', 'void')),
    before_json TEXT NOT NULL,
    after_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX trade_revisions_user_trade_idx ON trade_revisions(user_id, trade_id, created_at);
CREATE INDEX trade_orders_user_trade_idx ON trade_orders(user_id, trade_id);
