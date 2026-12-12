import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { syncIndustryReports } from '../../src/funds/industry-sync.js'
import { build } from '../helper'

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

test('同步多只持仓时，采集失败不阻塞其他基金，重试期间保留原报告', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'industry-sync')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'sync-test')
    const app = await build()
    const store = app.ledgerStore!
    const headers = { authorization: 'Bearer sync-test' }
    for (const fundCode of ['000001', '000002', '000003']) {
        const response = await app.inject({
            method: 'POST', url: '/api/trades', headers,
            payload: { fundCode, fundName: fundCode, type: 'buy', date: '2026-12-10', shares: 10, nav: 1, fee: 0 }
        })
        assert.equal(response.statusCode, 201, response.body)
    }
    const industries = [{ name: '金融业', weight: 20 }]
    store.saveIndustryReport({ fundCode: '000002', reportDate: '2026-06-30', industries })
    let attempts = 0
    vi.stubGlobal('fetch', async (url: URL) => {
        if (url.pathname.endsWith('/portfolio')) return Response.json({ allocations: [], reports: [] })
        if (url.pathname.includes('000002') && ++attempts <= 2) return new Response(null, { status: 503 })
        return Response.json({ reportDate: '2026-09-30', industries })
    })
    const delays: number[] = []
    const result = await syncIndustryReports({
        store, userId: 'industry-sync', collectorUrl: 'http://collector.test', signal: new AbortController().signal,
        log: app.log,
        delay: async (milliseconds) => {
            delays.push(milliseconds)
            assert.equal(store.getIndustryReport('000002')?.reportDate, '2026-06-30')
            assert.equal(store.getIndustryReport('000003')?.reportDate, '2026-09-30')
        }
    })

    assert.deepEqual(delays, [60_000, 180_000])
    assert.equal(result.updated, 3)
    assert.equal(store.getIndustryReport('000002')?.reportDate, '2026-09-30')
})
