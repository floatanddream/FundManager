-- 旧表的三类资产均为必填，历史报告未披露的字段需要保留为空。
CREATE TABLE fund_asset_history (
    fund_code TEXT NOT NULL,
    report_date TEXT NOT NULL,
    stock REAL,
    bond REAL,
    cash REAL,
    depositary_receipts REAL,
    PRIMARY KEY (fund_code, report_date)
);

INSERT INTO fund_asset_history (fund_code, report_date, stock, bond, cash)
SELECT fund_code, report_date, stock, bond, cash FROM fund_asset_allocations;

DROP TABLE fund_asset_allocations;
ALTER TABLE fund_asset_history RENAME TO fund_asset_allocations;

ALTER TABLE fund_stock_holdings ADD COLUMN market TEXT NOT NULL DEFAULT 'CN'
    CHECK (market IN ('CN', 'unknown'));
