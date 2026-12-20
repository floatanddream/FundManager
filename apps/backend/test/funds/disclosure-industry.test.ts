import { expect, test } from 'vitest'
import { summarizeIndustry } from '../../src/funds/disclosure-industry.js'

test('按二级行业汇总基金净值覆盖，并排除未分类和境外证券', () => {
    const result = summarizeIndustry({
        reportDate: '2026-06-30',
        full: false,
        stocks: [
            { code: '600001', name: '甲', weight: 3.126, industry: '半导体', market: 'CN' },
            { code: '600002', name: '乙', weight: 2, industry: '半导体', market: 'CN' },
            { code: '600003', name: '丙', weight: 4, industry: '白色家电', market: 'CN' },
            { code: '00700', name: '丁', weight: 5, industry: null, market: 'unknown' },
            { code: '600004', name: '戊', weight: 2, industry: null, market: 'CN' },
        ],
    })
    expect(result.coverage).toBe(9.13)
    expect(result.industries.map(({ name, weight }) => [name, weight])).toEqual([
        ['半导体', 5.13], ['白色家电', 4],
    ])
    expect(result.industries[0]?.stocks[0]?.code).toBe('600001')
})
