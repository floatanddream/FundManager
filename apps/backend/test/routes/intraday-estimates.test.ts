import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.useRealTimers()
})

test('批量估值按代码去重，前一批失败后仍处理下一批', async () => {
    vi.setSystemTime(new Date('2026-12-11T05:47:00.000Z'))
    const batches: string[][] = []
    vi.stubGlobal('fetch', async (_url: URL, options: RequestInit) => {
        const { fundCodes } = JSON.parse(String(options.body)) as { fundCodes: string[] }
        batches.push(fundCodes)
        if (batches.length === 1) return new Response(null, { status: 502 })
        return Response.json({
            estimates: {
                '000051': {
                    fundCode: '000051', tradeDate: '2026-12-11', estimatedAt: '2026-12-11T05:45:00.000Z',
                    nav: 1.25, changePercent: 3
                }
            }
        })
    })
    const app = await build()
    const { syncIntradayEstimates } = await import('../../src/funds/intraday-estimates.js')
    const codes = Array.from({ length: 51 }, (_, index) => String(index + 1).padStart(6, '0'))
    const failed = await syncIntradayEstimates(
        app.ledgerStore, 'http://collector.test', [...codes, codes[0]], '2026-12-11', new AbortController().signal, app.log
    )
    assert.equal(failed, true)
    assert.deepEqual(batches.map((batch) => batch.length), [50, 1])
    assert.equal(app.ledgerStore.getLastEstimate('000051')?.nav, 1.25)
})

test('持仓使用最新盘中预估，确认净值发布后只展示确认结果', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'estimate-test-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'estimate-test-token')
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://fund-collector.test')
    vi.setSystemTime(new Date('2026-12-11T05:47:00.000Z'))

    const fundCode = '001577'
    const tradeDate = '2026-12-11'
    const estimate = { fundCode, tradeDate, estimatedAt: '2026-12-11T05:43:00.000Z', nav: 1.2, changePercent: 2 }
    const latest = { ...estimate, estimatedAt: '2026-12-11T05:45:00.000Z', nav: 1.25, changePercent: 3 }
    const estimates = [estimate, latest, null]
    vi.stubGlobal('fetch', async (url: URL | string) => {
        if (String(url).endsWith('/intraday-estimates')) return Response.json({ estimates: { [fundCode]: estimates.shift() } })
        if (String(url).endsWith('/confirmed-nav')) return Response.json({ quote: { fundCode, navDate: tradeDate, nav: 1.24 } })
        return new Response('var r = [["001577","JS","嘉实低价策略股票"]];')
    })
    const app = await build()
    const headers = { authorization: 'Bearer estimate-test-token' }
    const trade = await app.inject({
        method: 'POST', url: '/api/trades', headers,
        payload: { fundCode, fundName: '嘉实低价策略股票', type: 'buy', date: '2026-12-10', shares: 100, nav: 1, fee: 1 }
    })
    assert.equal(trade.statusCode, 201, trade.payload)

    const { syncIntradayEstimates } = await import('../../src/funds/intraday-estimates.js')
    const signal = new AbortController().signal
    for (let attempt = 0; attempt < 3; attempt += 1) {
        await syncIntradayEstimates(app.ledgerStore, 'http://fund-collector.test', [fundCode], tradeDate, signal, app.log)
    }

    const before = (await app.inject({ url: `/api/assets/${fundCode}`, headers })).json().data
    assert.deepEqual(before.intradayEstimate, {
        tradeDate, estimatedAt: latest.estimatedAt, nav: 1.25, changePercent: 3, value: 125, holdingProfit: 24
    })
    assert.equal(before.position.navSource, 'trade')
    assert.equal(before.position.value, 100)

    const sync = await app.inject({ method: 'POST', url: `/api/funds/${fundCode}/nav/sync`, headers })
    assert.equal(sync.statusCode, 200, sync.payload)
    const confirmed = (await app.inject({ url: `/api/assets/${fundCode}`, headers })).json().data
    assert.equal(confirmed.intradayEstimate, null)
    assert.equal(confirmed.position.navSource, 'confirmed')
    assert.equal(confirmed.position.value, 124)
})
