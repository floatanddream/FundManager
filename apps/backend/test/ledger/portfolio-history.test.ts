import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, expect, test, vi } from 'vitest'
import { applyMigrations } from '../../src/plugins/database.js'
import { readPortfolio, writePortfolio } from '../../src/ledger/portfolio-store.js'
import { build } from '../helper'

afterEach(() => {
    vi.unstubAllEnvs()
})

test('旧版披露表升级后保留存托凭证，支持补入未披露债券比例的历史报告', () => {
    const db = new DatabaseSync(':memory:')
    try {
        db.exec(readFileSync(new URL('../../../../databases/007_portfolio.sql', import.meta.url), 'utf8'))
        db.exec(`ALTER TABLE fund_asset_allocations ADD COLUMN depositary_receipts REAL;
            ALTER TABLE fund_stock_holdings ADD COLUMN market TEXT NOT NULL DEFAULT 'CN';
            INSERT INTO fund_asset_allocations VALUES ('118001', '2026-09-30', 73.88, 0, 6.03, 20.57);`)
        applyMigrations(db)
        writePortfolio(db, '118001', {
            allocations: [{ reportDate: '2025-06-30', stock: 76.97, bond: null, cash: 6.81, depositaryReceipts: 16.64 }],
            reports: [],
        })
        applyMigrations(db)
        expect(readPortfolio(db, '118001').allocations).toMatchObject([
            { reportDate: '2026-09-30', bond: 0, depositaryReceipts: 20.57 },
            { reportDate: '2025-06-30', bond: null, depositaryReceipts: 16.64 },
        ])
    } finally {
        db.close()
    }
})

test('保存并读取最近十二期基金披露且不将境外证券关联到A股行业', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'portfolio-history')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'portfolio-history-token')
    const app = await build()
    const dates = ['2023-03-31', '2023-06-30', '2023-09-30', '2023-12-31', '2024-03-31', '2024-06-30',
        '2024-09-30', '2024-12-31', '2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31', '2026-03-31']
    const allocations = dates.map((reportDate, index) => ({
        reportDate, stock: 20 + index, bond: 30, cash: 10,
    }))
    app.ledgerStore!.savePortfolio('001577', {
        allocations,
        reports: [{ reportDate: '2025-12-31', full: false, stocks: [
            { code: '600001', name: '境内股票', weight: 3, industry: '半导体' },
            { code: '00700', name: '境外证券', weight: 2, industry: null, market: 'unknown' },
        ] }],
    })
    const result = app.ledgerStore!.getPortfolio('001577')
    expect(result.allocations).toHaveLength(12)
    expect(result.allocations[0]?.reportDate).toBe('2026-03-31')
    expect(result.reports[0]?.stocks).toMatchObject([
        { industry: '半导体', market: 'CN' }, { industry: null, market: 'unknown' },
    ])
})
