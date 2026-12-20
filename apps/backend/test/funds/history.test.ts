import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'
import { syncMarketTask } from '../../src/funds/catalog-sync.js'

const base = 'http://collector.test'

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
})

test('公告只采集一次，过期后采集失败仍可读取原分红，个人账本保持为空', async () => {
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', base)
    const app = await build()
    const dividends = [{ recordDate: '2026-12-01', exDate: '2026-12-02', paymentDate: '2026-12-07', cashPerShare: 0.052 }]
    const splits = [{ date: '2005-02-04', kind: '份额折算', ratio: '1:1.1838' }]
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ fundCode: '510050', dividends, splits }))
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
    vi.stubGlobal('fetch', fetch)
    const read = () => app.fundHistory.getEvents('510050')
    const [result] = await Promise.all([read(), read()])
    assert.deepEqual(result, { dividends, splits })
    assert.equal(fetch.mock.calls.length, 1)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 25 * 3_600_000)
    assert.deepEqual(await read(), result)
    assert.deepEqual(await read(), result)
    assert.equal(fetch.mock.calls.length, 2)
    assert.ok(app.catalogStore.getState('events:510050').nextRetryAt)
    assert.deepEqual(app.ledgerStore.getFundData('test', '510050').trades, [])
})

test('只对名单中的 ETF 补日线，增量更新最后一个交易日并保留早期记录', async () => {
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', base)
    const app = await build()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T18:00:00+08:00'))
    const bar = { open: 4, high: 4.2, low: 3.9, close: 4.1, volumeLots: 500, amount: 201000 }
    const bars = (dates: string[], source = 'eastmoney') => Response.json({
        fundCode: '510300', source, adjust: 'none',
        bars: dates.map((date) => ({ date, ...bar, volumeLots: source === 'sina' ? 500.25 : 500 }))
    })
    const fetch = vi.fn()
        .mockResolvedValueOnce(Response.json({ items: [{ fundCode: '510300', market: 'SH' }, { fundCode: '159919', market: 'SZ' }] }))
        .mockResolvedValueOnce(bars(['2026-12-16', '2026-12-17']))
        .mockResolvedValueOnce(bars(['2026-12-17', '2026-12-18']))
    vi.stubGlobal('fetch', fetch)
    await syncMarketTask('etfs', app.catalogStore, base, new AbortController().signal)
    assert.equal(await app.fundHistory.getDailyBars('011609'), null)
    const read = () => app.fundHistory.getDailyBars('510300')
    assert.equal((await read()).length, 2)
    vi.setSystemTime(new Date('2026-12-18T18:00:00+08:00'))
    assert.deepEqual((await read()).map((row: { date: string }) => row.date), ['2026-12-16', '2026-12-17', '2026-12-18'])
    assert.equal(fetch.mock.calls[2][0].searchParams.get('start'), '2026-12-17')
    await read()
    assert.equal(fetch.mock.calls.length, 3)
    vi.setSystemTime(new Date('2026-12-21T18:00:00+08:00'))
    const dates = ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21']
    fetch.mockResolvedValueOnce(new Response(null, { status: 429 })).mockResolvedValueOnce(bars(dates, 'sina'))
    const fallback = await read()
    assert.equal(app.fundHistory.getBarSource('510300'), 'sina')
    assert.equal(fallback.length, 4)
    assert.equal(fallback[0].volumeLots, 500.25)
    assert.equal(fetch.mock.calls[4][0].searchParams.get('start'), '1990-01-01')
    fetch.mockResolvedValueOnce(new Response(null, { status: 503 }))
    assert.deepEqual(await app.fundHistory.getDailyBars('159919'), [])
    assert.equal(fetch.mock.calls[5][0].searchParams.get('source'), 'sina')
    assert.equal(fetch.mock.calls[5][0].searchParams.get('market'), 'SZ')

    vi.setSystemTime(new Date('2026-12-22T18:00:00+08:00'))
    fetch.mockResolvedValueOnce(bars([...dates, '2026-12-22']))
    const recovered = await read()
    assert.equal(recovered.length, 5)
    assert.equal(recovered[0].volumeLots, 500)
    assert.equal(app.fundHistory.getBarSource('510300'), 'eastmoney')
    assert.equal(fetch.mock.calls[6][0].searchParams.get('start'), '1990-01-01')

    vi.setSystemTime(new Date('2026-12-23T18:00:00+08:00'))
    fetch.mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(bars(['2026-12-23'], 'sina'))
    assert.deepEqual(await read(), recovered)
    assert.equal(app.fundHistory.getBarSource('510300'), 'eastmoney')
})
