import { expect, test } from 'vitest'
import { calculateOverlap, type OverlapInput } from '../../src/ledger/asset-overlap.js'

const funds: OverlapInput[] = [
    {
        fundCode: '000001',
        fundName: '基金甲',
        fundType: '股票型',
        marketValue: 6000,
        reportDate: '2026-06-30',
        scope: 'full',
        isFeeder: false,
        stocks: [
            { code: '300750', name: '宁德时代', weight: 5, industry: '电池', market: 'CN' },
            { code: '600000', name: '浦发银行', weight: 2, industry: null, market: 'CN' }
        ]
    },
    {
        fundCode: '000002',
        fundName: '基金乙',
        fundType: '指数型',
        marketValue: 4000,
        reportDate: '2026-09-30',
        scope: 'partial',
        isFeeder: true,
        stocks: [
            { code: '300750', name: '宁德时代', weight: 2, industry: '电池', market: 'CN' },
            { code: '600000', name: '浦发银行', weight: 10, industry: null, market: 'unknown' }
        ]
    }
]

test('按基金净值权重折算共同股票并保留报告日期', () => {
    const result = calculateOverlap('latest', funds)
    expect(result).toMatchObject({
        totalValue: 10000,
        fundCount: 2,
        comparableFundCount: 2,
        overlapCount: 1,
        mixedReportDates: true,
        funds: [{ portfolioWeight: 60 }, { portfolioWeight: 40, unmatchedStockCount: 1, isFeeder: true }],
        stocks: [{
            stockCode: '300750',
            weight: 3.8,
            estimatedValue: 380,
            fundCount: 2,
            contributions: [
                { fundCode: '000001', reportDate: '2026-06-30', weight: 3, estimatedValue: 300 },
                { fundCode: '000002', reportDate: '2026-09-30', weight: 0.8, estimatedValue: 80 }
            ]
        }]
    })
})

test('缺报告基金仍计入组合权重分母', () => {
    const result = calculateOverlap('full', [
        funds[0],
        { ...funds[1], reportDate: null, scope: 'missing', stocks: [] }
    ])
    expect(result).toMatchObject({
        totalValue: 10000,
        funds: [{ portfolioWeight: 60 }, { portfolioWeight: 40 }],
        comparableFundCount: 1,
        overlapCount: 0,
        stocks: []
    })
})
