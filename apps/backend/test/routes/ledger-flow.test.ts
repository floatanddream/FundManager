import assert from 'node:assert/strict'
import { test } from 'vitest'
import { build } from '../helper'

test('用独立内存账本从录入交易核对到资产详情', async () => {
    process.env.FUND_LEDGER_DB_PATH = ':memory:'
    process.env.FUND_LEDGER_USER_ID = 'flow-test-user'
    process.env.FUND_LEDGER_TOKEN = 'flow-test-secret'
    const app = await build()
    const headers = { authorization: 'Bearer flow-test-secret' }
    const fund = { fundCode: '001557', fundName: '天弘中证500指数增强C' }
    const trades = [
        { type: 'buy', date: '2026-01-05', shares: 100, nav: 1, fee: 1 },
        { type: 'buy', date: '2026-01-06', shares: 100, nav: 1.5, fee: 1 },
        { type: 'sell', date: '2026-01-07', shares: 50, nav: 1.6, fee: 0.5 },
    ]
    for (const trade of trades) {
        const response = await app.inject({
            method: 'POST', url: '/api/trades', headers, payload: { ...fund, ...trade },
        })
        assert.equal(response.statusCode, 201, response.payload)
    }
    const rejected = await app.inject({
        method: 'POST', url: '/api/trades', headers,
        payload: { ...fund, ...trades[2], shares: 151 },
    })
    assert.equal(rejected.statusCode, 409, rejected.payload)
    const ledger = await app.inject({ url: '/api/trades', headers })
    assert.equal(ledger.json().length, 3)
    assert.deepEqual(ledger.json().map((trade: { cashAmount: number }) => trade.cashAmount), [79.5, 151, 101])
    const assets = await app.inject({ url: '/api/assets', headers })
    const summary = assets.json()
    assert.equal(summary.totalValue, 240)
    assert.equal(summary.totalCost, 189)
    assert.equal(summary.holdingProfit, 51)
    assert.equal(summary.realizedProfit, 16.5)
    assert.equal(summary.positions.length, 1)
    const detail = await app.inject({ url: '/api/assets/001557', headers })
    assert.deepEqual(detail.json().position, summary.positions[0])
    assert.equal(detail.json().position.navSource, 'trade')
    assert.equal(detail.json().position.shares, 150)
    assert.equal(detail.json().trades.length, 3)
})

test('交易重试只入账一次，同一幂等键不能修改原交易', async () => {
    process.env.FUND_LEDGER_DB_PATH = ':memory:'
    process.env.FUND_LEDGER_USER_ID = 'retry-test-user'
    process.env.FUND_LEDGER_TOKEN = 'retry-test-secret'
    const app = await build()
    const headers = { authorization: 'Bearer retry-test-secret', 'idempotency-key': 'test-purchase-1' }
    const payload = { fundCode: '001557', fundName: '基金', type: 'buy', date: '2026-01-05', shares: 10, nav: 1, fee: 0 }
    const first = await app.inject({ method: 'POST', url: '/api/trades', headers, payload })
    assert.equal(first.statusCode, 201)
    const retry = await app.inject({ method: 'POST', url: '/api/trades', headers, payload })
    assert.equal(retry.statusCode, 200)
    assert.equal(retry.json().id, first.json().id)
    const conflict = await app.inject({ method: 'POST', url: '/api/trades', headers, payload: { ...payload, shares: 11 } })
    assert.equal(conflict.statusCode, 409)
    const ledger = await app.inject({ url: '/api/trades', headers })
    assert.equal(ledger.json().length, 1)
})
