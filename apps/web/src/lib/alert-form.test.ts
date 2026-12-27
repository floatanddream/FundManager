import { expect, test } from 'vitest'
import type { AlertFundSummary } from '@fundmanager/contracts'
import { conditionDisabledReason, parseAlertThreshold, previewAlertNav } from './alert-form'

const summary: AlertFundSummary = {
    fundCode: '011609', fundName: '科创50联接C', intradaySupported: true, estimateStatus: 'available',
    estimate: { nav: 1.653, estimatedAt: '2026-12-25T02:00:00.000Z' },
    previousNav: { nav: 1.6, navDate: '2026-12-24' }, confirmedNav: { nav: 1.66, navDate: '2026-12-25' },
    position: null, dailyChangePercent: 3.3125, rules: [],
}

test('日跌幅用上一确认净值，相对跌幅新建用当前估值，编辑保留原基准', () => {
    expect(previewAlertNav('dailyDrop', 3, summary)).toBeCloseTo(1.552)
    expect(previewAlertNav('relativeDrop', 3, summary)?.toFixed(4)).toBe('1.6034')
    const baseline = { nav: 1.7, estimatedAt: '2026-12-24T02:00:00.000Z' }
    expect(previewAlertNav('relativeDrop', 3, summary, baseline)).toBeCloseTo(1.649)
})

test('空仓仍能设置价格预警，过期估值不能作为新基准', () => {
    const stale = { ...summary, estimateStatus: 'staleEstimate' } as const
    expect(conditionDisabledReason('navBelow', stale)).toBeNull()
    expect(conditionDisabledReason('holdingLoss', summary)).toBeTruthy()
    expect(conditionDisabledReason('relativeRise', stale)).toBeTruthy()
    expect(previewAlertNav('relativeRise', 3, stale)).toBeNull()
})

test('阈值按单位限制精度，拒绝零和超出范围的跌幅', () => {
    expect(parseAlertThreshold('1.60001234', 'navBelow')).toBe(1.60001234)
    expect(parseAlertThreshold('1.00001', 'dailyDrop')).toBeNull()
    expect(parseAlertThreshold('0', 'navAbove')).toBeNull()
    expect(parseAlertThreshold('101', 'holdingLoss')).toBeNull()
})
