import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'

const fund = { fundCode: '001577', fundName: '嘉实低价策略股票' }
const base = '/api/trade-orders'

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

async function ledger() {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'order-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'order-test')
    vi.stubGlobal('fetch', async () => new Response('var r = [];'))
    const app = await build()
    const headers = { authorization: 'Bearer order-test' }

    async function post(url: string, status: number, payload?: object, key?: string) {
        const response = await app.inject({
            method: 'POST', url, payload,
            headers: key ? { ...headers, 'idempotency-key': key } : headers
        })
        assert.equal(response.statusCode, status, response.body)
        return response.json().data
    }

    async function get(url: string) {
        const response = await app.inject({ url, headers })
        assert.equal(response.statusCode, 200, response.body)
        return response.json().data
    }

    return { post, get }
}

test('首次申购可留空预计日期，手动确认和重试只产生一笔交易', async () => {
    const { post, get } = await ledger()
    const buy = { ...fund, type: 'buy', date: '2026-12-07', amount: 101 }
    const pending = await post(base, 201, buy, 'buy-1')
    assert.equal(pending.status, 'pending')
    assert.equal(pending.expectedDate, undefined)
    assert.equal((await post(base, 200, buy, 'buy-1')).id, pending.id)
    assert.deepEqual((await get('/api/assets')).positions, [])
    assert.deepEqual(await get('/api/trades'), [])

    const confirm = base + '/' + pending.id + '/confirm'
    const input = { date: '2026-12-08', shares: 100, nav: 1, fee: 1 }
    const result = await post(confirm, 200, input)
    assert.equal(result.status, 'confirmed')
    assert.equal((await post(confirm, 200, input)).tradeId, result.tradeId)
    const { position, trades } = await get('/api/assets/001577')
    assert.equal(trades.length, 1)
    assert.equal(trades[0].id, result.tradeId)
    assert.deepEqual([position.shares, position.availableShares, position.cost], [100, 100, 101])
})

test('赎回冻结可用份额，撤销释放，确认时结转成本，到账不重复扣减', async () => {
    const { post, get } = await ledger()
    await post('/api/trades', 201, { ...fund, type: 'buy', date: '2026-12-07', shares: 100, nav: 1, fee: 0 })
    const sell = { ...fund, type: 'sell', date: '2026-12-08', shares: 30, expectedDate: '2026-12-09' }
    const first = await post(base, 201, sell)
    assert.equal((await get(base))[0].expectedDate, sell.expectedDate)
    const frozen = (await get('/api/assets')).positions[0]
    assert.deepEqual([frozen.shares, frozen.availableShares, frozen.cost], [100, 70, 100])
    await post(base, 409, { ...sell, shares: 80 })
    await post('/api/trades', 409, { ...fund, type: 'sell', date: sell.date, shares: 80, nav: 1.5, fee: 0 })
    assert.equal((await post(base + '/' + first.id + '/cancel', 200)).status, 'cancelled')
    assert.equal((await get('/api/assets/001577')).position.availableShares, 100)

    const url = base + '/' + (await post(base, 201, sell)).id
    const confirmed = await post(url + '/confirm', 200, { date: sell.expectedDate, nav: 1.5, fee: 0.5 })
    assert.equal(confirmed.status, 'awaiting_settlement')
    assert.equal(confirmed.cashAmount, 44.5)
    const before = await get('/api/assets/001577')
    const { shares, availableShares, cost, realizedProfit } = before.position
    assert.deepEqual([shares, availableShares, cost, realizedProfit], [70, 70, 70, 14.5])
    assert.equal((await post(url + '/settle', 200)).status, 'settled')
    assert.deepEqual(await get('/api/assets/001577'), before)
})
