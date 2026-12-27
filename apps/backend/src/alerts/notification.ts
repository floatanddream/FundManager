import { randomUUID } from 'node:crypto'
import type { AlertNotification, AlertRule } from '@fundmanager/contracts'
import type { Evaluation, MarketEvent } from './types.js'

/** 仅在频率判断通过后调用。保存当时的计算依据，后续查询无需重放交易或读取当前规则。 */
export function createNotification(
    rule: AlertRule, fundName: string, event: MarketEvent, evaluation: Evaluation, triggeredAt: string
): AlertNotification {
    const { actual, baseline, marketTime, position } = evaluation
    if (actual === null || evaluation.status !== 'matched') throw new Error('预警未达到条件，无法生成消息')
    const daily = rule.condition === 'dailyRise' || rule.condition === 'dailyDrop'
    const baselineAt = daily && event.source === 'estimate' ? event.previousNav?.navDate : rule.baseline?.estimatedAt
    return {
        id: randomUUID(),
        ruleId: rule.id,
        fundCode: rule.fundCode,
        fundName,
        condition: rule.condition,
        frequency: rule.frequency,
        threshold: rule.threshold,
        actualValue: actual,
        baselineValue: baseline,
        source: event.source,
        marketTime,
        triggeredAt,
        readAt: null,
        snapshot: {
            nav: event.source === 'estimate' ? event.estimate.nav : event.quote.nav,
            baselineAt: baselineAt ?? null,
            shares: position?.shares ?? null,
            cost: position?.cost ?? null,
            value: position?.value ?? null
        }
    }
}
