import { test, expect } from 'vitest'
import type { FundNavPoint } from '@fundmanager/contracts'
import { simulateFundDca } from '../../src/funds/dca-simulation.js'

const history: FundNavPoint[] = [
    { date: '2026-01-30', nav: 1, cumulativeNav: 1, changePercent: 0 },
    { date: '2026-02-02', nav: 1.1, cumulativeNav: 1.1, changePercent: 10 },
    { date: '2026-02-27', nav: 1.2, cumulativeNav: 1.2, changePercent: 9 },
    { date: '2026-03-02', nav: 1.25, cumulativeNav: 1.25, changePercent: 4 },
]

test('每月按开始日号执行，非交易日顺延，外扣手续费并按登记日持仓分红', () => {
    const result = simulateFundDca('000001', {
        startDate: '2026-01-31', endDate: '2026-03-31', frequency: 'month', amount: 1000,
        feeRate: 0.01, dividendMode: 'cash',
    }, history, [{ recordDate: '2026-02-27', exDate: '2026-03-02', paymentDate: '2026-03-02', cashPerShare: 0.1 }], [])
    expect(result.actualContributions).toBe(2)
    expect(result.skippedPeriods).toBe(1)
    expect(result.dividends).toBeCloseTo(90.009, 3)
    expect(result.invested).toBe(2000)
    expect(result.xirrPercent).not.toBeNull()
    expect(result.value).toBeCloseTo(2115.2115, 3)
})

test('每日频率只在有净值的交易日扣款，红利再投增加份额', () => {
    const result = simulateFundDca('000001', {
        startDate: '2026-01-30', endDate: '2026-02-02', frequency: 'day', amount: 100,
        feeRate: 0, dividendMode: 'reinvest',
    }, history.slice(0, 2), [{ recordDate: '2026-01-30', exDate: '2026-02-02', paymentDate: null, cashPerShare: 0.1 }], [])
    expect(result.actualContributions).toBe(2)
    expect(result.skippedPeriods).toBe(0)
    expect(result.points[1].invested).toBe(200)
    expect(result.value).toBeCloseTo(210)
})

test('尚未持有满一天不报年化，一年内单笔投入按实际持有天数年化', () => {
    const request = {
        startDate: '2026-01-30', endDate: '2026-02-27', frequency: 'month' as const, amount: 100,
        feeRate: 0, dividendMode: 'cash' as const,
    }
    expect(simulateFundDca('000001', request, history.slice(0, 1), [], []).xirrPercent).toBeNull()
    expect(simulateFundDca('000001', request, history, [], []).xirrPercent).toBeCloseTo((1.2 ** (365 / 28) - 1) * 100)
})

test('份额折算调整持仓，区间无净值返回不可用状态', () => {
    const result = simulateFundDca('000001', {
        startDate: '2026-01-30', endDate: '2026-02-02', frequency: 'day', amount: 100,
        feeRate: 0, dividendMode: 'cash',
    }, history.slice(0, 2), [], [{ date: '2026-02-02', kind: '折算', ratio: '1:2' }])
    expect(result.value).toBe(320)
    expect(simulateFundDca('000001', {
        startDate: '2027-01-01', endDate: '2027-02-01', frequency: 'month', amount: 100,
        feeRate: 0, dividendMode: 'cash',
    }, history, [], []).status).toBe('unavailable')
})
