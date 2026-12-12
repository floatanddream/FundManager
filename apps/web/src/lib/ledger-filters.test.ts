import { describe, expect, it } from 'vitest'
import type { TradeListItem, TradeOrderResponse } from '@fundmanager/contracts'
import { emptyLedgerFilters, filterTradeOrders, filterTrades, tradeStatuses } from './ledger-filters'

const trades = [
    { id: 'buy-1', fundCode: '001577', fundName: '基金甲', type: 'buy', date: '2026-12-08', shares: 100,
        nav: 1, fee: 0, cashAmount: 100, createdAt: 'now' },
    { id: 'sell-1', fundCode: '001577', fundName: '基金甲', type: 'sell', date: '2026-12-10', shares: 10,
        nav: 1.2, fee: 0, cashAmount: 12, createdAt: 'now' },
] as TradeListItem[]

const orders = [
    { id: 'order-1', tradeId: 'sell-1', fundCode: '001577', fundName: '基金甲', type: 'sell',
        date: '2026-12-09', expectedDate: '2026-12-10', shares: 10, status: 'awaiting_settlement' },
] as TradeOrderResponse[]
const statuses = tradeStatuses(orders)

describe('账本共同筛选', () => {
    it('按申请日期筛选申请，按实际确认日期筛选成交记录，并关联赎回状态', () => {
        const awaiting = { ...emptyLedgerFilters, query: '基金甲', type: 'sell', status: 'awaiting_settlement' }
        expect(filterTradeOrders(orders, trades, awaiting)).toHaveLength(1)
        expect(filterTrades(trades, awaiting, statuses)).toEqual([trades[1]])

        const requestDate = { ...emptyLedgerFilters, from: '2026-12-09', to: '2026-12-09' }
        expect(filterTradeOrders(orders, trades, requestDate)).toHaveLength(1)
        expect(filterTrades(trades, requestDate, statuses)).toHaveLength(0)
    })

    it('已确认筛选同时包含有效成交记录和已确认申请，已作废申请不计入已确认', () => {
        const confirmedOrders: TradeOrderResponse[] = [
            { ...orders[0], tradeVoided: true },
            { id: 'confirmed', fundCode: '001577', fundName: '基金甲', type: 'buy', amount: 100,
                date: '2026-12-07', tradeId: 'buy-1', status: 'confirmed' },
        ]
        const confirmed = { ...emptyLedgerFilters, status: 'confirmed' }
        expect(filterTrades(trades, confirmed, statuses)).toHaveLength(2)
        expect(filterTradeOrders(confirmedOrders, trades, confirmed).map((order) => order.id)).toEqual(['confirmed'])
        expect(filterTradeOrders(confirmedOrders, trades, { ...confirmed, status: 'voided' })).toHaveLength(1)
    })
})
