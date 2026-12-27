import type { AlertRule } from '@fundmanager/contracts'
import { calculatePosition } from '../ledger/calculations.js'
import type { Trade } from '../ledger/types.js'
import type { Evaluation, MarketEvent } from './types.js'

// 消除百分比计算中二进制浮点误差对等值阈值的影响。
function atLeast(actual: number, threshold: number): boolean {
    const tolerance = Number.EPSILON * Math.max(1, Math.abs(actual), Math.abs(threshold)) * 8
    return actual >= threshold - tolerance
}

/**
 * 根据已校验的行情计算单条规则，调用方负责账本隔离及规则生效时间。
 *
 * @param rule 当前账本的预警规则
 * @param event 已校验时效和顺序的行情
 * @param trades 当前账本中该基金的交易，持仓亏损按净值日取有效记录
 * @returns 判断结果，跳过的数据不能用于判定规则恢复
 */
export function evaluateAlert(rule: AlertRule, event: MarketEvent, trades: Trade[] = []): Evaluation {
    const marketTime = event.source === 'estimate' ? event.estimate.estimatedAt : event.quote.navDate
    const result: Evaluation = {
        status: 'skipped', actual: null, threshold: rule.threshold, baseline: null, marketTime, reason: null
    }

    if (rule.condition === 'holdingLoss') {
        if (event.source !== 'confirmed') {
            return { ...result, reason: 'missingConfirmedNav' }
        }
        const relevantTrades = trades.filter(trade => !trade.voided && trade.date <= event.quote.navDate)
        if (!relevantTrades.length) {
            return { ...result, reason: 'noPosition' }
        }
        const position = calculatePosition(relevantTrades, event.quote)
        if (position.shares <= 0) {
            return { ...result, reason: 'noPosition' }
        }
        if (position.cost <= 0) {
            return { ...result, reason: 'missingCost' }
        }
        const actual = position.holdingProfit / position.cost * 100
        return {
            ...result, actual, baseline: position.cost,
            position: { shares: position.shares, cost: position.cost, value: position.value },
            status: atLeast(-actual, rule.threshold) ? 'matched' : 'unmatched'
        }
    }

    if (event.source !== 'estimate') {
        return { ...result, reason: 'missingEstimate' }
    }
    const nav = event.estimate.nav
    if (rule.condition === 'navBelow' || rule.condition === 'navAbove') {
        const matched = rule.condition === 'navBelow' ? atLeast(rule.threshold, nav) : atLeast(nav, rule.threshold)
        return { ...result, actual: nav, status: matched ? 'matched' : 'unmatched' }
    }

    const isDaily = rule.condition === 'dailyDrop' || rule.condition === 'dailyRise'
    const baseline = isDaily ? event.previousNav?.nav : rule.baseline?.nav
    if (baseline === undefined || baseline <= 0) {
        return { ...result, reason: isDaily ? 'missingPreviousNav' : 'missingEstimate' }
    }
    const actual = (nav / baseline - 1) * 100
    const isDrop = rule.condition === 'dailyDrop' || rule.condition === 'relativeDrop'
    const matched = isDrop
        ? atLeast(baseline * (1 - rule.threshold / 100), nav)
        : atLeast(nav, baseline * (1 + rule.threshold / 100))
    return { ...result, actual, baseline, status: matched ? 'matched' : 'unmatched' }
}
