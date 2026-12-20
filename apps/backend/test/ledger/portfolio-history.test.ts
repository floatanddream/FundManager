import { afterEach, expect, test, vi } from 'vitest'
import { build } from '../helper'

afterEach(() => {
    vi.unstubAllEnvs()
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
