-- 兼容已添加存托凭证列、但仍要求三类资产比例非空的旧版披露表。
CREATE TABLE fund_asset_allocations_nullable (
    fund_code TEXT NOT NULL,
    report_date TEXT NOT NULL,
    stock REAL,
    bond REAL,
    cash REAL,
    depositary_receipts REAL,
    PRIMARY KEY (fund_code, report_date)
);

INSERT INTO fund_asset_allocations_nullable (fund_code, report_date, stock, bond, cash, depositary_receipts)
SELECT fund_code, report_date, stock, bond, cash, depositary_receipts FROM fund_asset_allocations;

DROP TABLE fund_asset_allocations;
ALTER TABLE fund_asset_allocations_nullable RENAME TO fund_asset_allocations;
