import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'

const fund = { fundCode: '001577', fundName: '嘉实低价策略股票' }
const headers = { authorization: 'Bearer dividend-test-token' }

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

test.each([
    {
        name: '现金分红增加已实现收益，部分赎回仍按原成本结转',
        payload: { type: 'cash_dividend', date: '2026-12-09', dividendAmount: 10 },
        cashAmount: 10,
        interim: { shares: 100, cost: 120 },
        final: { shares: 70, cost: 84, value: 105, holdingProfit: 21, realizedProfit: 19 }
    },
    {
        name: '红利再投按确认份额加仓，后续赎回按新成本结转',
        payload: { type: 'dividend_reinvestment', date: '2026-12-09', shares: 8, dividendAmount: 10 },
        cashAmount: 0,
        interim: { shares: 108, cost: 130 },
        final: { shares: 78, cost: 93.89, value: 117, holdingProfit: 23.11, realizedProfit: 18.89 }
    }
])('$name', async ({ payload, cashAmount, interim, final }) => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'dividend-test-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'dividend-test-token')
    vi.stubGlobal('fetch', async () => new Response('var r = [];'))
    const app = await build()

    const post = (input: object, key?: string) => app.inject({
        method: 'POST', url: '/api/trades',
        headers: key ? { ...headers, 'idempotency-key': key } : headers,
        payload: { ...fund, ...input }
    })
    const getPosition = async () => {
        const response = await app.inject({ url: `/api/assets/${fund.fundCode}`, headers })
        assert.equal(response.statusCode, 200, response.body)
        return response.json().data.position
    }

    assert.equal((await post({ type: 'buy', date: '2026-12-07', shares: 60, nav: 1, fee: 0 })).statusCode, 201)
    assert.equal((await post({ type: 'buy', date: '2026-12-08', shares: 40, nav: 1.5, fee: 0 })).statusCode, 201)

    const incomplete = await post({ ...payload, dividendAmount: undefined })
    assert.equal(incomplete.statusCode, 400, incomplete.body)

    const dividend = await post(payload, 'platform-dividend')
    assert.equal(dividend.statusCode, 201, dividend.body)
    const record = dividend.json().data
    assert.equal(record.dividendAmount, 10)
    assert.equal(record.cashAmount, cashAmount)
    assert.equal(record.nav, undefined)
    const replay = await post(payload, 'platform-dividend')
    assert.equal(replay.statusCode, 200, replay.body)
    assert.equal(replay.json().data.id, record.id)

    const { shares, cost, realizedProfit, nav, navDate } = await getPosition()
    assert.deepEqual({ shares, cost }, interim)
    assert.equal(realizedProfit, 10)
    assert.equal(nav, 1.5)
    assert.equal(navDate, '2026-12-08')

    const sell = await post({ type: 'sell', date: '2026-12-10', shares: 30, nav: 1.5, fee: 0 })
    assert.equal(sell.statusCode, 201, sell.body)
    const position = await getPosition()
    for (const [field, value] of Object.entries(final)) {
        assert.equal(position[field], value, field)
    }

    const assets = await app.inject({ url: '/api/assets', headers })
    assert.equal(assets.statusCode, 200, assets.body)
    const { totalValue, totalCost, holdingProfit, realizedProfit: totalRealized } = assets.json().data
    assert.deepEqual(
        [totalValue, totalCost, holdingProfit, totalRealized],
        [final.value, final.cost, final.holdingProfit, final.realizedProfit]
    )

    const trades = await app.inject({ url: `/api/trades?fundCode=${fund.fundCode}`, headers })
    assert.equal(trades.statusCode, 200, trades.body)
    assert.equal(trades.json().data.length, 4)
    assert.equal(trades.json().data.find((trade: { id: string }) => trade.id === record.id)?.type, payload.type)
})
