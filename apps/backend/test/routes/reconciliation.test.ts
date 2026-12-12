import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'

const fund = { fundCode: '001577', fundName: '嘉实低价策略股票' }
const buy = { ...fund, type: 'buy', shares: 100, date: '2026-12-07', nav: 1, fee: 0 }
const sell = { ...fund, type: 'sell', shares: 30, date: '2026-12-09', nav: 1.5, fee: 0 }
const path = '/api/assets/001577'

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

async function ledger() {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'audit-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'audit-test')
    vi.stubGlobal('fetch', async () => new Response('var r = [];'))
    const app = await build()

    return async (method: 'POST' | 'GET' | 'PATCH', url: string, status: number, payload?: object) => {
        const response = await app.inject({ method, url, payload, headers: { authorization: 'Bearer audit-test' } })
        assert.equal(response.statusCode, status, response.body)
        return response.json().data
    }
}

test('修正漏记手续费后重算赎回成本，作废重复交易后对账只保留有效流水', async () => {
    const request = await ledger()
    const first = await request('POST', '/api/trades', 201, buy)
    const duplicate = await request('POST', '/api/trades', 201, buy)
    await request('POST', '/api/trades', 201, sell)
    const url = '/api/trades/' + first.id
    await request('PATCH', url, 200, { version: 0, fee: 1 })
    await request('PATCH', url, 409, { version: 0, fee: 2 })
    const duplicateUrl = '/api/trades/' + duplicate.id
    await request('POST', duplicateUrl + '/void', 200, { version: 0 })

    const rows = await request('GET', path + '/reconciliation', 200)
    assert.equal(rows.length, 2)
    assert.deepEqual([rows[0].shares, rows[0].cost, rows[1].shares, rows[1].cost], [100, 101, 70, 70.7])
    const { position, trades } = await request('GET', path, 200)
    assert.deepEqual([position.shares, position.cost, position.realizedProfit], [70, 70.7, 14.7])
    assert.equal(trades.find((item: { id: string }) => item.id === duplicate.id).voided, true)
    const history = await request('GET', url + '/revisions', 200)
    assert.equal(history.length, 1)
    assert.deepEqual([history[0].before.fee, history[0].after.fee, history[0].after.version], [0, 1, 1])
    assert.equal((await request('GET', duplicateUrl + '/revisions', 200))[0].action, 'void')
})

test('修正会造成后续赎回或冻结份额不足时，原交易和历史保持不变', async () => {
    const request = await ledger()
    const first = await request('POST', '/api/trades', 201, buy)
    const url = '/api/trades/' + first.id
    await request('POST', '/api/trades', 201, sell)
    await request('PATCH', url, 409, { version: 0, shares: 20 })
    await request('POST', '/api/trade-orders', 201, { ...fund, type: 'sell', date: '2026-12-10', shares: 60 })
    await request('PATCH', url, 409, { version: 0, shares: 80 })
    assert.deepEqual(await request('GET', url + '/revisions', 200), [])
    const { position } = await request('GET', path, 200)
    assert.deepEqual([position.shares, position.availableShares], [70, 10])
})
