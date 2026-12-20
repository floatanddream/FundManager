import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.useRealTimers()
})

async function setup() {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'history')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'history-test')
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://collector.test')
    const app = await build()
    await app.catalogStore.upsertFunds([{
        fundCode: '510300', fundName: '沪深300ETF', fundType: '指数型-股票', pinyin: null, pinyinAbbr: null
    }])
    const get = async (path: string) => {
        const result = await app.inject({ url: '/api/funds/510300/' + path, headers: { authorization: 'Bearer history-test' } })
        assert.equal(result.statusCode, 200)
        return result.json().data
    }
    return { app, get }
}

test('净值先按首尾日期筛选，再按日期倒序返回', async () => {
    const { get } = await setup()
    const points = ['2026-12-09', '2026-12-10', '2026-12-11'].map((date) => ({
        date, nav: 4, cumulativeNav: null, changePercent: null
    }))
    vi.stubGlobal('fetch', async () => Response.json({ points }))
    const page = await get('nav-history?startDate=2026-12-10&endDate=2026-12-11')
    assert.equal(page.total, 2)
    assert.deepEqual(page.items, [points[2], points[1]])
})

test('按自然周聚合区间内的成交日，缺失成交量时仍返回成交额', async () => {
    const { app, get } = await setup()
    assert.equal((await get('klines')).status, 'unavailable')
    app.catalogStore.replaceEtfs([{ fundCode: '510300', market: 'SH' }])
    vi.stubGlobal('fetch', async () => Response.json({
        fundCode: '510300', source: 'eastmoney', adjust: 'none', bars: [
            { date: '2026-12-10', open: 4, close: 4.1, high: 4.2, low: 3.9, volumeLots: 12, amount: 4800 },
            { date: '2026-12-11', open: 4.1, close: 4.2, high: 4.3, low: 4, volumeLots: null, amount: 4100 },
            { date: '2026-12-14', open: 4.2, close: 4, high: 4.2, low: 4, volumeLots: 10, amount: 4100 }
        ]
    }))
    const { bars } = await get('klines?period=custom&interval=week&startDate=2026-12-10&endDate=2026-12-14')
    assert.equal(bars.length, 2)
    assert.deepEqual(bars[0], { date: '2026-12-11', open: 4, high: 4.3, low: 3.9, close: 4.2, volumeLots: null, amount: 8900 })
})

test('已到除息日但发放日未知的分红，更新失败时仍能读取旧公告', async () => {
    const { get } = await setup()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T16:00:00Z'))
    const dividends = [{ recordDate: '2026-12-17', exDate: '2026-12-18', paymentDate: null, cashPerShare: 0.1 }]
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ fundCode: '510300', dividends, splits: [] }))
        .mockResolvedValueOnce(new Response(null, { status: 503 })))
    const current = await get('events')
    assert.equal(current.dividends[0].status, 'exDividend')
    vi.setSystemTime(Date.now() + 25 * 3_600_000)
    const cached = await get('events')
    assert.equal(cached.status, 'stale')
    assert.equal(cached.updatedAt, current.updatedAt)
})
