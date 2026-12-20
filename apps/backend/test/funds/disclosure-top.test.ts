import { expect, test } from 'vitest'
import { summarizeTopHoldings } from '../../src/funds/disclosure-top.js'

test('季报新进前十的股票在上期有披露时仍显示权重变化', () => {
    const stock = { code: '688347', name: '华虹宏力', weight: 1.46, industry: null }
    const previous = Array.from({ length: 10 }, (_, index) => ({
        code: String(600000 + index), name: `上期重仓 ${index + 1}`, weight: 1, industry: null,
    }))
    const [latest] = summarizeTopHoldings([
        { reportDate: '2026-09-30', full: false, stocks: [stock] },
        { reportDate: '2026-06-30', full: false, stocks: [
            ...previous,
            { ...stock, weight: 0.42 },
        ] },
    ])
    expect(latest?.previousDate).toBe('2026-06-30')
    expect(latest?.stocks[0]).toMatchObject({ entered: true, change: 1.04 })
})
