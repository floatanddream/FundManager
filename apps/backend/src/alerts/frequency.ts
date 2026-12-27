import type { AlertRule } from '@fundmanager/contracts'
import type { AlertStateStore } from '../ledger/alert-state-store.js'
import type { Evaluation } from './types.js'

const cooldownMilliseconds = 30 * 60_000

/**
 * 按规则频率决定是否写入消息，并在调用方的事务中更新状态。
 *
 * @remarks 跳过的数据不会改变触线状态。调用方须将消息和状态放在同一事务中。
 * @param states 预警运行状态存储
 * @param userId 规则所属账本
 * @param rule 当前开启的规则
 * @param evaluation 当前行情的条件判断结果
 * @param tradeDate 北京时间报价交易日或确认净值日
 * @param now 本次处理的 UTC 时间
 * @returns 本次是否需要写入消息
 */
export function applyFrequency(
    states: AlertStateStore, userId: string, rule: AlertRule, evaluation: Evaluation, tradeDate: string, now: string
): boolean {
    if (!rule.enabled || evaluation.status === 'skipped') return false
    const previous = states.get(userId, rule.id)
    if (previous && evaluation.marketTime <= previous.lastEventAt) return false

    const matched = evaluation.status === 'matched'
    let notify = matched
    if (previous && matched) {
        if (rule.frequency === 'daily') {
            notify = previous.lastTriggeredDate !== tradeDate
        } else if (rule.frequency === 'eachCrossing') {
            const elapsed = previous.lastTriggeredAt ? Date.parse(now) - Date.parse(previous.lastTriggeredAt) : Infinity
            notify = !previous.isMatched && elapsed >= cooldownMilliseconds
        } else {
            // 从其他频率切到仅一次时，持续触线不重发，恢复后的下一次触线仍然有效。
            notify = !previous.isMatched
        }
    }
    states.save(userId, rule.id, {
        lastEventAt: evaluation.marketTime,
        isMatched: matched,
        lastTriggeredAt: notify ? now : previous?.lastTriggeredAt ?? null,
        lastTriggeredDate: notify ? tradeDate : previous?.lastTriggeredDate ?? null
    }, now)
    if (notify && rule.frequency === 'once') states.disableRule(userId, rule.id, now)
    return notify
}
