-- 名单独立于全市场搜索目录，两个来源更新的时间可能不同。
CREATE TABLE IF NOT EXISTS fund_etfs (
    fund_code TEXT PRIMARY KEY,
    market TEXT NOT NULL CHECK (market IN ('SH', 'SZ'))
);

-- 每只基金一次读取完整公告，空数组表示来源确认无记录。
CREATE TABLE IF NOT EXISTS fund_public_events (
    fund_code TEXT PRIMARY KEY,
    dividends TEXT NOT NULL,
    splits TEXT NOT NULL
);

-- 同一基金只保留一个来源，切换时在同一事务内替换整段日线。
CREATE TABLE IF NOT EXISTS fund_etf_sources (
    fund_code TEXT PRIMARY KEY,
    source TEXT NOT NULL CHECK (source IN ('eastmoney', 'sina'))
);

-- 不复权成交价，成交量按手，成交额按元。
CREATE TABLE IF NOT EXISTS fund_etf_daily (
    fund_code TEXT NOT NULL,
    trade_date TEXT NOT NULL,
    open_price REAL NOT NULL,
    high_price REAL NOT NULL,
    low_price REAL NOT NULL,
    close_price REAL NOT NULL,
    volume_lots REAL,
    amount REAL,
    PRIMARY KEY (fund_code, trade_date)
);
