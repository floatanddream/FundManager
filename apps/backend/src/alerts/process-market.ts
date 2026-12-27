import { getBeijingDate } from '../funds/trading-calendar.js'
import type { AlertNotification } from '@fundmanager/contracts'
import { publishAlert } from './connections.js'
import { estimateValidSince } from '../ledger/alert-context.js'
import type { LedgerStore } from '../ledger/store.js'
import type { IntradayEstimate, Quote, Trade } from '../ledger/types.js'
import { evaluateAlert } from './evaluate.js'
import { applyFrequency } from './frequency.js'
import { createNotification } from './notification.js'
import type { Evaluation, MarketEvent } from './types.js'

interface RuleDecision {
    userId: string;    //所属账本(必填)

    ruleId: string;    //本次判断的规则(必填)

    evaluation: Evaluation;    //当前行情的判断结果(必填)

    notification?: AlertNotification;    //仅通过频率判断并入库后提供(非必填)
}

// 事务失败时不会进入推送阶段，断线的用户可通过站内消息补查。
function commitMarket<T extends { decisions: RuleDecision[] }>(store: LedgerStore, write: () => T): T {
    const result = store.marketTransaction(write)
    for (const { userId, notification } of result.decisions) {
        if (notification) publishAlert(store, userId, { type: 'notification', data: notification })
    }
    return result
}

// 行情共享，规则和交易按账本隔离。确认净值可能晚发布，不能用净值日零点代替发布时间。
function processMarket(store: LedgerStore, fundCode: string, event: MarketEvent, now: string) {
    const trades = new Map<string, Trade[]>()
    const time = event.source === 'estimate' ? event.estimate.estimatedAt : now
    const tradeDate = event.source === 'estimate' ? event.estimate.tradeDate : event.quote.navDate
    return store.alerts.enabledForFund(fundCode).flatMap(({ userId, rule }) => {
        if (time <= rule.effectiveAfter || (rule.condition === 'holdingLoss') !== (event.source === 'confirmed')) return []
        if (event.source === 'confirmed') {
            if (event.quote.navDate < getBeijingDate(new Date(rule.effectiveAfter))) return []
            if (!trades.has(userId)) trades.set(userId, store.listTrades(userId, fundCode))
        }
        const evaluation = evaluateAlert(rule, event, trades.get(userId))
        const decision: RuleDecision = { userId, ruleId: rule.id, evaluation }
        if (applyFrequency(store.alertStates, userId, rule, evaluation, tradeDate, now)) {
            const fundName = store.alerts.fundName(userId, fundCode)
            decision.notification = createNotification(rule, fundName, event, evaluation, now)
            store.notifications.insert(userId, decision.notification)
        }
        return [decision]
    })
}

/** 调用方已核对交易日及采集字段。入库前重新检查时段，定时与手动刷新只接受一次同时间报价。 */
export function acceptEstimate(store: LedgerStore, estimate: IntradayEstimate, now: Date, previousDay?: string) {
    const since = estimateValidSince(now)
    const { estimatedAt, fundCode, tradeDate } = estimate
    if (!since || tradeDate !== getBeijingDate(now) || estimatedAt < since.toISOString() || estimatedAt > now.toISOString()) {
        return { status: 'stale' as const, decisions: [] }
    }
    return commitMarket(store, () => {
        const latest = store.getLastEstimate(fundCode)
        if (latest && latest.estimatedAt >= estimatedAt) {
            const status = latest.estimatedAt === estimatedAt ? 'unchanged' as const : 'stale' as const
            return { status, decisions: [] }
        }
        store.saveIntradayEstimate(estimate)
        const previousNav = previousDay ? store.getNavOnDate(fundCode, previousDay) : null
        const decisions = processMarket(store, fundCode, { source: 'estimate', estimate, previousNav }, now.toISOString())
        return { status: 'updated' as const, decisions }
    })
}

/** 只对新增净值日执行持仓判断。旧日期更正可写入行情，但不追发预警。返回行情是否发生变化。 */
export function acceptConfirmedNav(store: LedgerStore, fundCode: string, quote: Quote, now: Date) {
    if (quote.navDate > getBeijingDate(now)) return { updated: false, decisions: [] }
    return commitMarket(store, () => {
        const latest = store.getNavHistory(fundCode, '0001-01-01', 1)[0]
        const updated = store.saveConfirmedNav(fundCode, quote)
        if (!updated || (latest && latest.navDate >= quote.navDate)) return { updated, decisions: [] }
        const decisions = processMarket(store, fundCode, { source: 'confirmed', quote }, now.toISOString())
        return { updated, decisions }
    })
}
