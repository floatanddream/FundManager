import { describe, expect, it } from 'vitest'
import { buildTradeEventMarkers } from './TradeEventMarkers'

const trades = [
    { id: 'a', date: '2026-06-22', type: 'buy' as const, nav: 1, shares: 10, fee: 0, cashAmount: 10 },
    { id: 'b', date: '2026-06-23', type: 'sell' as const, nav: 1.1, shares: 2, fee: 0, cashAmount: 2.2 },
]

describe('buildTradeEventMarkers', () => {
    it('日线分别标记申购和赎回', () => {
        const result = buildTradeEventMarkers([{ date: '2026-06-22', value: 1 }, { date: '2026-06-23', value: 1.1 }], trades, 'day')
        expect(result).toHaveLength(2)
        expect(result[0].label).toBe('B')
        expect(result[1].label).toBe('S')
    })

    it('未匹配净值日不生成标记', () => {
        const result = buildTradeEventMarkers([{ date: '2026-06-22', value: 1 }], trades, 'day')
        expect(result).toHaveLength(1)
    })
    it('周线保留确认日期并排除自选区间以前的交易', () => {
        const points = [{ date: '2026-06-26', value: 1.2 }]
        expect(buildTradeEventMarkers(points, trades, 'week')[0].label).toBe('BS')
        const range = { startDate: '2026-06-23', endDate: '2026-06-26', period: 'custom', interval: 'week' } as const
        expect(buildTradeEventMarkers(points, trades, 'week', range)[0].trades).toEqual([trades[1]])
    })
})
