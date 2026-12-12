import assert from 'node:assert/strict'
import { test } from 'vitest'
import type { ProfitHistoryRow } from '@fundmanager/contracts'
import { calculateHistoricalTrend } from '../../src/ledger/profit-trend.js'

function row(date: string, totalProfit: number, dailyProfit: number | null): ProfitHistoryRow {
    return {
        date,
        nav: 1,
        shares: 100,
        cost: 100,
        unitCost: 1,
        value: 100 + totalProfit,
        holdingProfit: totalProfit,
        realizedProfit: 0,
        totalProfit,
        dailyProfit,
        buyAmount: 0,
        sellAmount: 0,
        cashDividend: 0,
        reinvestmentAmount: 0,
        tradeIds: []
    }
}

test('按近月和粒度聚合时保留累计盈亏并以区间前数据计算收益', () => {
    const rows = [
        row('2026-11-11', 100, 5),
        row('2026-11-12', 110, 10),
        row('2026-11-13', 115, 5),
        row('2026-11-16', 125, 10),
        row('2026-12-11', 130, 5)
    ]

    const daily = calculateHistoricalTrend('001577', rows, { period: '1m', interval: 'day' }, '2026-12-12')
    assert.equal(daily.periodProfit, 20)
    assert.equal(daily.totalProfit, 130)
    assert.deepEqual(daily.points.map((point) => point.date), ['2026-11-13', '2026-11-16', '2026-12-11'])

    const weekly = calculateHistoricalTrend('001577', rows, { period: 'all', interval: 'week' }, '2026-12-12')
    assert.deepEqual(weekly.points.map((point) => [point.date, point.totalProfit, point.dailyProfit]), [
        ['2026-11-13', 115, 5],
        ['2026-11-16', 125, 10],
        ['2026-12-11', 130, 5]
    ])

    const monthly = calculateHistoricalTrend('001577', rows, { period: 'all', interval: 'month' }, '2026-12-12')
    assert.deepEqual(monthly.points.map((point) => [point.date, point.totalProfit]), [
        ['2026-11-16', 125],
        ['2026-12-11', 130]
    ])
    const yearly = calculateHistoricalTrend('001577', rows, { period: 'all', interval: 'year' }, '2026-12-12')
    assert.deepEqual(yearly.points.map((point) => [point.date, point.totalProfit]), [['2026-12-11', 130]])
})

test('三月末近一个月从三月一日开始，区间中间缺少净值仍可用两端计算收益', () => {
    const gapRows = [
        row('2026-02-27', 100, 10),
        row('2026-03-02', 110, 10),
        row('2026-03-31', 120, null)
    ]
    const monthEnd = calculateHistoricalTrend(
        '001577', gapRows, { period: '1m', interval: 'day' }, '2026-03-31'
    )
    assert.deepEqual(monthEnd.points.map((point) => point.date), ['2026-03-02', '2026-03-31'])
    assert.equal(monthEnd.periodProfit, 20)
    assert.equal(monthEnd.status, 'pending')
})

test('近一周包含今天以及之前六个自然日，按周一归组', () => {
    const rows = [
        row('2026-12-04', 10, 1),
        row('2026-12-07', 12, 2),
        row('2026-12-08', 15, 3),
        row('2026-12-11', 20, 5)
    ]
    const result = calculateHistoricalTrend(
        '001577', rows, { period: '1w', interval: 'week' }, '2026-12-12'
    )
    assert.deepEqual(result.points.map((point) => [point.date, point.totalProfit, point.dailyProfit]), [
        ['2026-12-11', 20, 5]
    ])
    assert.equal(result.periodProfit, 10)
})
