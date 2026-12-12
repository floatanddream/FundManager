import assert from 'node:assert/strict'
import { test } from 'vitest'
import { calculatePosition } from '../src/ledger/calculations.js'
import type { Quote, Trade } from '../src/ledger/types.js'

const fundCode = '000001'
const fundName = '示例基金'

function assertMoney(actual: number, expected: number): void {
    assert.ok(Math.abs(actual - expected) < 0.00000001, `期望金额 ${expected}，实际金额 ${actual}`)
}

function makeTrade(
    id: string,
    type: 'buy' | 'sell',
    date: string,
    shares: number,
    nav: number,
    fee: number
): Trade {
    return {
        id,
        userId: 'test-user',
        fundCode,
        fundName,
        type,
        date,
        shares,
        nav,
        fee,
        createdAt: `${date}T12:00:00.000Z`
    }
}

test('按加权平均成本合并多笔买入并计算持仓盈亏', () => {
    const trades = [
        makeTrade('1', 'buy', '2026-01-05', 100, 1, 5),
        makeTrade('2', 'buy', '2026-01-06', 50, 1.2, 3)
    ]
    const quote: Quote = { nav: 1.3, navDate: '2026-01-07', source: 'confirmed' }

    const position = calculatePosition(trades, quote)

    assert.ok(position)
    assert.equal(position.shares, 150)
    assertMoney(position.cost, 168)
    assert.equal(position.nav, 1.3)
    assertMoney(position.value, 195)
    assertMoney(position.holdingProfit, 27)
    assert.equal(position.realizedProfit, 0)
    assert.equal(position.navSource, 'confirmed')
})

test('部分卖出按卖出前平均成本结转并扣除买卖手续费', () => {
    const trades = [
        makeTrade('1', 'buy', '2026-01-05', 100, 1, 5),
        makeTrade('2', 'buy', '2026-01-06', 50, 1.2, 3),
        makeTrade('3', 'sell', '2026-01-07', 40, 1.5, 2)
    ]
    const quote: Quote = { nav: 1.3, navDate: '2026-01-08', source: 'confirmed' }

    const position = calculatePosition(trades, quote)

    assert.ok(position)
    assert.equal(position.shares, 110)
    assertMoney(position.cost, 123.2)
    assertMoney(position.value, 143)
    assertMoney(position.holdingProfit, 19.8)
    assertMoney(position.realizedProfit, 13.2)
})

test('清仓时保留已实现盈亏，重新买入后仍累计历史已实现盈亏', () => {
    const closedTrades = [
        makeTrade('1', 'buy', '2026-01-05', 10, 1, 0),
        makeTrade('2', 'sell', '2026-01-06', 10, 1.5, 0)
    ]
    const closedPosition = calculatePosition(closedTrades, null)

    assert.ok(closedPosition)
    assert.equal(closedPosition.shares, 0)
    assert.equal(closedPosition.cost, 0)
    assertMoney(closedPosition.realizedProfit, 5)

    const reopenedTrades = [
        ...closedTrades,
        makeTrade('3', 'buy', '2026-01-07', 20, 1.25, 0)
    ]
    const reopenedPosition = calculatePosition(reopenedTrades, null)

    assert.ok(reopenedPosition)
    assert.equal(reopenedPosition.shares, 20)
    assertMoney(reopenedPosition.cost, 25)
    assert.equal(reopenedPosition.nav, 1.25)
    assert.equal(reopenedPosition.navDate, '2026-01-07')
    assertMoney(reopenedPosition.value, 25)
    assertMoney(reopenedPosition.holdingProfit, 0)
    assertMoney(reopenedPosition.realizedProfit, 5)
    assert.equal(reopenedPosition.navSource, 'trade')
})

test('净值计算的金额按分四舍五入', () => {
    const trades = [makeTrade('1', 'buy', '2026-01-05', 100, 1.00495, 0)]
    const quote: Quote = { nav: 1.00495, navDate: '2026-01-05', source: 'confirmed' }

    const position = calculatePosition(trades, quote)

    assert.ok(position)
    assertMoney(position.cost, 100.5)
    assertMoney(position.value, 100.5)
    assertMoney(position.holdingProfit, 0)
})

test('部分赎回分摊半分钱时向上取整，最终清仓后剩余成本归零', () => {
    const trades = [
        makeTrade('1', 'buy', '2026-01-05', 1, 1, 0.01),
        makeTrade('2', 'sell', '2026-01-06', 0.5, 1, 0),
        makeTrade('3', 'sell', '2026-01-07', 0.5, 1, 0)
    ]

    const partialPosition = calculatePosition(trades.slice(0, 2), null)
    const closedPosition = calculatePosition(trades, null)

    assert.ok(partialPosition)
    assert.equal(partialPosition.shares, 0.5)
    assertMoney(partialPosition.cost, 0.5)
    assertMoney(partialPosition.realizedProfit, -0.01)
    assert.ok(closedPosition)
    assert.equal(closedPosition.shares, 0)
    assertMoney(closedPosition.cost, 0)
    assertMoney(closedPosition.realizedProfit, -0.01)
})
