import assert from 'node:assert/strict'
import { afterEach, beforeEach, test, vi } from 'vitest'
import { build } from '../helper'

beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('var r = [["001557","TH","天弘中证500指数增强C"]];')))
})

afterEach(() => {
    vi.unstubAllGlobals()
})

test('用独立内存账本从录入交易核对到资产详情', async () => {
    process.env.FUND_LEDGER_DB_PATH = ':memory:'
    process.env.FUND_LEDGER_USER_ID = 'flow-test-user'
    process.env.FUND_LEDGER_TOKEN = 'flow-test-secret'
    const app = await build()
    const headers = { authorization: 'Bearer flow-test-secret' }
    const fund = { fundCode: '001557', fundName: '3421' }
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
        assert.equal(response.json().code, 201)
        assert.equal(response.json().errorCode, null)
        assert.equal(response.json().msg, `已记录基金 001557 的${trade.type === 'buy' ? '申购' : '赎回'}交易`)
    }
    const rejected = await app.inject({
        method: 'POST', url: '/api/trades', headers,
        payload: { ...fund, ...trades[2], shares: 151 },
    })
    assert.equal(rejected.statusCode, 409, rejected.payload)
    assert.equal(rejected.json().code, 409)
    assert.equal(rejected.json().errorCode, 'INSUFFICIENT_SHARES')
    assert.equal(rejected.json().data, null)
    const ledger = await app.inject({ url: '/api/trades', headers })
    assert.equal(ledger.json().data.length, 3)
    assert.equal(ledger.json().msg, '已查询账本交易记录，共 3 笔')
    assert.equal(ledger.json().data[0].fundName, '3421')
    assert.equal(ledger.json().data[0].displayFundName, '天弘中证500指数增强C')
    assert.deepEqual(ledger.json().data.map((trade: { cashAmount: number }) => trade.cashAmount), [79.5, 151, 101])
    const assets = await app.inject({ url: '/api/assets', headers })
    const summary = assets.json().data
    assert.equal(assets.json().msg, '已查询账本资产汇总，共 1 只持有基金')
    assert.equal(summary.totalValue, 240)
    assert.equal(summary.totalCost, 189)
    assert.equal(summary.holdingProfit, 51)
    assert.equal(summary.realizedProfit, 16.5)
    assert.equal(summary.positions.length, 1)
    assert.equal(summary.positions[0].fundName, '3421')
    assert.equal(summary.positions[0].displayFundName, '天弘中证500指数增强C')
    const detail = await app.inject({ url: '/api/assets/001557', headers })
    assert.equal(detail.json().msg, '已查询基金 001557 的资产详情')
    assert.deepEqual(detail.json().data.position, summary.positions[0])
    assert.equal(detail.json().data.position.navSource, 'trade')
    assert.equal(detail.json().data.position.shares, 150)
    assert.equal(detail.json().data.trades.length, 3)
    assert.equal(detail.json().data.trades[0].displayFundName, '天弘中证500指数增强C')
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
    assert.equal(retry.json().data.id, first.json().data.id)
    assert.equal(retry.json().msg, '基金 001557 的申购交易已入账，已返回原记录')
    const conflict = await app.inject({ method: 'POST', url: '/api/trades', headers, payload: { ...payload, shares: 11 } })
    assert.equal(conflict.statusCode, 409)
    assert.equal(conflict.json().code, 409)
    assert.equal(conflict.json().errorCode, 'IDEMPOTENCY_CONFLICT')
    const ledger = await app.inject({ url: '/api/trades', headers })
    assert.equal(ledger.json().data.length, 1)
})
