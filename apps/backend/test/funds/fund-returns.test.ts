import assert from 'node:assert/strict'
import { test } from 'vitest'
import { calculateFundReturns } from '../../src/funds/fund-returns.js'

test('按最近净值计算阶段收益，成立以来以成立日有效净值为基准', () => {
    const points = [
        { date: '2026-12-11', nav: 1, cumulativeNav: null, changePercent: null },
        { date: '2026-12-14', nav: 1.1, cumulativeNav: null, changePercent: 10 },
        { date: '2026-12-15', nav: 1.1, cumulativeNav: null, changePercent: 0 },
        { date: '2026-12-16', nav: 1.1, cumulativeNav: null, changePercent: 0 },
        { date: '2026-12-17', nav: 1.1, cumulativeNav: null, changePercent: 0 },
        { date: '2026-12-18', nav: 1.21, cumulativeNav: null, changePercent: 10 },
    ]
    const result = calculateFundReturns(points, '2026-12-11', '2026-12-19')
    assert.equal(result.asOf, '2026-12-18')
    assert.equal(result.returns['1w'], 21)
    assert.equal(result.returns.all, 21)
    assert.equal(result.returns['1m'], null)
})

test('缺少基金成立日期时不推测成立以来收益', () => {
    const points = [
        { date: '2026-12-11', nav: 1, cumulativeNav: null, changePercent: null },
        { date: '2026-12-14', nav: 1.1, cumulativeNav: null, changePercent: 10 },
    ]
    assert.equal(calculateFundReturns(points, null, '2026-12-18').returns.all, null)
})
