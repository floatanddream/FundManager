import assert from 'node:assert/strict'
import type { FundPerformanceResponse } from '@fundmanager/contracts'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'

const headers = { authorization: 'Bearer performance-test' }

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.useRealTimers()
})

test('查询未持有基金的历史净值，按月取点并复合平台日增长率', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'performance-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'performance-test')
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://collector.test')
    vi.setSystemTime(new Date('2026-12-12T04:00:00.000Z'))
    vi.stubGlobal('fetch', async (url: URL) => {
        assert.equal(url.pathname, '/v1/funds/001577/performance')
        return Response.json({ points: [
            { date: '2026-12-08', nav: 1.1, cumulativeNav: 1.2, changePercent: 10 },
            { date: '2026-12-09', nav: 1.21, cumulativeNav: 1.31, changePercent: 10 },
            { date: '2026-12-10', nav: 1.089, cumulativeNav: 1.189, changePercent: -10 }
        ] })
    })
    const app = await build()
    const response = await app.inject({
        url: '/api/funds/001577/performance?period=1w&interval=month',
        headers
    })
    assert.equal(response.statusCode, 200, response.body)
    const data = response.json().data as FundPerformanceResponse
    assert.equal(data.source, 'collector')
    assert.equal(data.changePercent, 8.9)
    assert.deepEqual(data.points.map((point) => point.date), ['2026-12-10'])
    const custom = await app.inject({
        url: '/api/funds/001577/performance?period=custom&startDate=2026-12-09&endDate=2026-12-10', headers
    })
    assert.equal(custom.json().data.changePercent, -1)
    assert.equal(custom.json().data.points[0].cumulativeNav, 1.31)
})

test('采集失败时回退本地净值，并在缺少平台日增长率时不计算区间涨跌幅', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'performance-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'performance-test')
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://collector.test')
    vi.setSystemTime(new Date('2026-12-12T04:00:00.000Z'))
    vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }))
    const app = await build()
    app.ledgerStore!.saveConfirmedNav('001557', {
        nav: 1.23,
        navDate: '2026-12-11',
        source: 'confirmed'
    })
    const response = await app.inject({ url: '/api/funds/001557/performance?period=1w', headers })
    assert.equal(response.statusCode, 200, response.body)
    const data = response.json().data as FundPerformanceResponse
    assert.equal(data.source, 'local')
    assert.equal(data.changePercent, null)
    assert.deepEqual(data.points, [{ date: '2026-12-11', nav: 1.23, cumulativeNav: null, changePercent: null }])
})

test('自定义历史范围缺少日期时返回可理解的参数错误', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'performance-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'performance-test')
    vi.setSystemTime(new Date('2026-12-12T04:00:00.000Z'))
    const app = await build()
    const response = await app.inject({ url: '/api/funds/001577/performance?period=custom', headers })
    assert.equal(response.statusCode, 400)
    assert.match(response.json().msg, /起止日期/)
})
