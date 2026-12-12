import type { TradeListItem, TradeOrderResponse } from '@fundmanager/contracts'
import { displayedFundName } from './format'

export interface LedgerFilterState {
    query: string;    //基金代码或名称，空字符串不限(必填)

    type: string;    //交易类型，all 表示不限(必填)

    status: string;    //申请或成交状态，all 表示不限(必填)

    from: string;    //起始日期，空字符串不限(必填)

    to: string;    //截止日期，空字符串不限(必填)
}

export const emptyLedgerFilters: LedgerFilterState = { query: '', type: 'all', status: 'all', from: '', to: '' }

/** 查找申请关联的成交记录，用于同步申请的确认、作废和到账状态。 */
export function linkedTrade(order: TradeOrderResponse, tradesById: ReadonlyMap<string, TradeListItem>) {
    return order.tradeId ? tradesById.get(order.tradeId) : undefined
}

/** 用未筛选的全部申请关联到账状态，申请日与实际确认日可能不同。 */
export function tradeStatuses(orders: TradeOrderResponse[]) {
    const statuses = new Map<string, string>()
    for (const order of orders) {
        if (order.tradeId) statuses.set(order.tradeId, order.tradeVoided ? 'voided' : order.status)
    }
    return statuses
}

/** 交易已经入账时，额外标明赎回款是否到账。 */
export function tradeStatusLabel(trade: TradeListItem, statuses: ReadonlyMap<string, string>) {
    const status = statuses.get(trade.id)
    if (trade.voided || status === 'voided') return '已作废'
    if (status === 'awaiting_settlement') return '待到账'
    if (status === 'settled') return '已到账'
    return '已确认'
}

/** 按实际确认或分红日筛选。已确认包含全部有效成交，到账状态只匹配关联赎回。 */
export function filterTrades(trades: TradeListItem[], filters: LedgerFilterState, statuses: ReadonlyMap<string, string>) {
    const query = filters.query.trim().toLocaleLowerCase()
    return trades.filter((trade) => {
        const status = trade.voided ? 'voided' : statuses.get(trade.id) ?? 'confirmed'
        return matchesFund(trade, query)
            && (filters.type === 'all' || filters.type === trade.type)
            && (filters.status === 'all' || filters.status === status || (filters.status === 'confirmed' && status !== 'voided'))
            && (!filters.from || trade.date >= filters.from)
            && (!filters.to || trade.date <= filters.to)
    })
}

/** 返回符合共同筛选条件的申请，按申请日期筛选并匹配其关联交易状态。 */
export function filterTradeOrders(
    orders: TradeOrderResponse[],
    trades: TradeListItem[],
    filters: LedgerFilterState
) {
    const tradesById = new Map(trades.map((trade) => [trade.id, trade]))
    return orders.filter((order) => {
        const query = filters.query.trim().toLocaleLowerCase()
        const trade = linkedTrade(order, tradesById)
        const status = order.tradeVoided || trade?.voided ? 'voided' : order.status
        const statusMatches = filters.status === 'all' || status === filters.status
            || (filters.status === 'confirmed' && !!order.tradeId && status !== 'voided')
        return matchesFund(trade ?? order, query)
            && (filters.type === 'all' || filters.type === order.type)
            && statusMatches
            && (!filters.from || order.date >= filters.from)
            && (!filters.to || order.date <= filters.to)
    })
}

function matchesFund(record: { fundCode: string; fundName: string; displayFundName?: string }, query: string) {
    return !query || record.fundCode.toLocaleLowerCase().includes(query)
        || displayedFundName(record).toLocaleLowerCase().includes(query)
}
