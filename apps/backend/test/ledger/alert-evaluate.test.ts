import { describe, expect, test } from 'vitest'
import type { AlertCondition, AlertRule } from '@fundmanager/contracts'
import { evaluateAlert } from '../../src/alerts/evaluate.js'
import type { MarketEvent } from '../../src/alerts/types.js'
import type { Trade } from '../../src/ledger/types.js'

const estimate: MarketEvent = {
    source: 'estimate',
    estimate: {
        fundCode: '001577', tradeDate: '2026-12-25', estimatedAt: '2026-12-25T02:00:00.000Z',
        nav: 1.6, changePercent: -3.2
    },
    previousNav: { nav: 1.653, navDate: '2026-12-24', source: 'confirmed' }
}

// 构造同一基金的预警，基准与上一确认净值保持不同。
function rule(condition: AlertCondition, threshold: number): AlertRule {
    return {
        id: 'rule', fundCode: '001577', condition, threshold, enabled: true, frequency: 'once',
        baseline: { nav: 1.65, estimatedAt: '2026-12-24T02:00:00.000Z' },
        effectiveAfter: '2026-12-24T02:00:00.000Z', createdAt: '2026-12-24T02:00:00.000Z',
        updatedAt: '2026-12-24T02:00:00.000Z'
    }
}

const buy: Trade = {
    id: 'buy', userId: 'user', fundCode: '001577', fundName: '基金', type: 'buy', date: '2026-12-20',
    shares: 100, nav: 1, fee: 0, createdAt: '2026-12-20T02:00:00.000Z'
}

describe('预警条件判断', () => {
    test('连续估值先达到日跌幅再达到指定净值，相对跌幅使用创建基准', () => {
        const daily = rule('dailyDrop', 3)
        const absolute = rule('navBelow', 1.6)
        const relative = rule('relativeDrop', 3)
        relative.baseline = { nav: 1.64, estimatedAt: '2026-12-25T01:55:00.000Z' }
        const at = (nav: number): MarketEvent => ({ ...estimate, estimate: { ...estimate.estimate, nav } })

        expect(evaluateAlert(daily, at(1.62)).status).toBe('unmatched')
        expect(evaluateAlert(daily, at(1.603))).toMatchObject({ status: 'matched', baseline: 1.653 })
        expect(evaluateAlert(absolute, at(1.603)).status).toBe('unmatched')
        expect(evaluateAlert(absolute, at(1.6)).status).toBe('matched')
        expect(evaluateAlert(relative, at(1.6))).toMatchObject({ status: 'unmatched', baseline: 1.64 })
        expect(evaluateAlert(relative, at(1.59)).status).toBe('matched')
    })

    test('绝对净值和日涨跌幅包含等值，日涨跌幅使用上一确认净值', () => {
        expect(evaluateAlert(rule('navBelow', 1.6), estimate).status).toBe('matched')
        expect(evaluateAlert(rule('navAbove', 1.6), estimate).status).toBe('matched')
        expect(evaluateAlert(rule('navBelow', 1.59), estimate).status).toBe('unmatched')
        expect(evaluateAlert(rule('dailyDrop', 3), estimate)).toMatchObject({ status: 'matched', baseline: 1.653 })
        expect(evaluateAlert(rule('dailyRise', 3), estimate).status).toBe('unmatched')
        const rise = { ...estimate, estimate: { ...estimate.estimate, nav: 1.648 }, previousNav: { ...estimate.previousNav!, nav: 1.6 } }
        expect(evaluateAlert(rule('dailyRise', 3), rise).status).toBe('matched')
        const rounded = {
            ...estimate, estimate: { ...estimate.estimate, nav: 0.9659, changePercent: -2.25 },
            previousNav: { ...estimate.previousNav!, nav: 0.9881 }
        }
        expect(evaluateAlert(rule('dailyDrop', 2.25), rounded).status).toBe('unmatched')
    })

    test('相对涨跌幅使用锁定基准，缺少上一净值只影响日涨跌幅', () => {
        const noPrevious = { ...estimate, previousNav: null }
        expect(evaluateAlert(rule('dailyDrop', 3), noPrevious)).toMatchObject({
            status: 'skipped', reason: 'missingPreviousNav'
        })
        expect(evaluateAlert(rule('relativeDrop', 3), noPrevious)).toMatchObject({ status: 'matched', baseline: 1.65 })
        expect(evaluateAlert(rule('relativeRise', 3), noPrevious).status).toBe('unmatched')
        const rise = { ...estimate, estimate: { ...estimate.estimate, nav: 1.7325 } }
        expect(evaluateAlert(rule('relativeRise', 5), rise).status).toBe('matched')
        expect(evaluateAlert(rule('relativeDrop', 3), estimate).status).toBe('matched')
    })

    test('持仓亏损按确认净值日重放交易，跳过作废、未来交易和已清仓', () => {
        const confirmed: MarketEvent = {
            source: 'confirmed', quote: { nav: 0.9, navDate: '2026-12-24', source: 'confirmed' }
        }
        const loss = rule('holdingLoss', 10)
        const future = { ...buy, id: 'future', date: '2026-12-25' }
        expect(evaluateAlert(loss, confirmed, [buy, future, { ...buy, id: 'void', voided: true }]))
            .toMatchObject({ status: 'matched', actual: -10, baseline: 100 })
        expect(evaluateAlert(loss, estimate, [buy]).status).toBe('skipped')
        const sell: Trade = { ...buy, id: 'sell', type: 'sell', date: '2026-12-23' }
        expect(evaluateAlert(loss, confirmed, [buy, sell])).toMatchObject({ status: 'skipped', reason: 'noPosition' })
        expect(evaluateAlert(loss, confirmed, [])).toMatchObject({ status: 'skipped', reason: 'noPosition' })
    })
})
