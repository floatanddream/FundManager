import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, test, vi } from 'vitest'
import { fastify } from 'fastify'
import { backfillNavHistory } from '../../src/funds/nav-history.js'
import { createSqliteLedgerStore } from '../../src/ledger/sqlite-store.js'
import { applyMigrations } from '../../src/plugins/database.js'

afterEach(() => vi.unstubAllGlobals())

test('同一基金跨账本合并净值区间，仍有持仓时补查到目标日', async ({ onTestFinished }) => {
    const db = new DatabaseSync(':memory:')
    onTestFinished(() => db.close())
    applyMigrations(db)
    const store = createSqliteLedgerStore(db)
    const buy = { fundCode: '000001', fundName: '测试基金', type: 'buy', shares: 10, nav: 1, fee: 0 } as const
    store.createTrade('a', { ...buy, date: '2026-12-07' })
    store.createTrade('a', { ...buy, type: 'sell', date: '2026-12-08' })
    store.createTrade('b', { ...buy, date: '2026-12-09' })
    const requests: URL[] = []
    vi.stubGlobal('fetch', async (input: URL) => {
        const url = new URL(input)
        if (url.pathname === '/v1/market/trading-days') {
            return Response.json({ dates: ['07', '08', '09', '10', '11'].map((day) => '2026-12-' + day) })
        }
        requests.push(url)
        return Response.json({ navs: [] })
    })
    const app = fastify()
    onTestFinished(() => app.close())
    const retry = await backfillNavHistory(store, 'http://collector.test', '2026-12-11',
        new AbortController().signal, app.log)
    assert.equal(retry, false)
    assert.equal(requests.length, 1)
    assert.equal(requests[0].searchParams.get('startDate'), '2026-12-07')
    assert.equal(requests[0].searchParams.get('endDate'), '2026-12-11')
})
