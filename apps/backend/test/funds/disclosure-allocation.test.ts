import { expect, test } from 'vitest'
import { summarizeAllocation } from '../../src/funds/disclosure-allocation.js'

test('计算其他资产及负债并按两位小数展示', () => {
    expect(summarizeAllocation({
        reportDate: '2026-09-30', stock: 85.27, bond: 0, cash: 16.65,
    })).toEqual({
        reportDate: '2026-09-30', stock: 85.27, bond: 0, cash: 16.65, other: -1.92,
    })
})

test('资产配置缺项时不估算差额', () => {
    expect(summarizeAllocation({
        reportDate: '2026-09-30', stock: null, bond: 20, cash: 30, depositaryReceipts: 5,
    }).other).toBeNull()
})
