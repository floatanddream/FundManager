import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'

const headers = { authorization: 'Bearer nav-test-token' }
const syncUrl = '/api/funds/001557/nav/sync'
const collectorUrl = 'http://fund-collector.test/v1/funds/001557/confirmed-nav'
const confirmedNav = { fundCode: '001557', navDate: '2026-01-06', nav: 1.20 }

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

async function buildLedger() {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'nav-test-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'nav-test-token')
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://fund-collector.test')
    const app = await build()
    const trade = await app.inject({
        method: 'POST', url: '/api/trades', headers,
        payload: { fundCode: '001557', fundName: '嘉实低价策略股票', type: 'buy', date: '2026-01-05', shares: 100, nav: 1, fee: 1 }
    })
    assert.equal(trade.statusCode, 201, trade.payload)
    return app
}

test('同步确认净值后重新估值，重复同步同一净值不重复写入', async () => {
    const collector = vi.fn(async (url: string | URL) => {
        if (String(url) === collectorUrl) return Response.json({ quote: confirmedNav })
        return new Response('var r = [["001557","JS","嘉实低价策略股票"]];')
    })
    vi.stubGlobal('fetch', collector)
    const app = await buildLedger()

    const before = await app.inject({ url: '/api/assets/001557', headers })
    assert.equal(before.json().data.position.navSource, 'trade')

    const unauthorized = await app.inject({ method: 'POST', url: syncUrl })
    assert.equal(unauthorized.statusCode, 401, unauthorized.payload)
    assert.equal(unauthorized.json().msg, '缺少账本访问令牌，请先连接账本')
    assert.equal(collector.mock.calls.some(([url]) => String(url) === collectorUrl), false)

    const formRequest = await app.inject({
        method: 'POST', url: syncUrl, headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' }
    })
    assert.equal(formRequest.statusCode, 415, formRequest.payload)
    assert.equal(formRequest.json().msg, '请求内容类型不受支持，请使用 application/json')

    const first = await app.inject({
        method: 'POST', url: syncUrl, headers: { ...headers, 'content-type': 'application/json' }, payload: '{}'
    })
    assert.equal(first.statusCode, 200, first.payload)
    assert.deepEqual(first.json().data, { fundCode: '001557', status: 'updated', quote: confirmedNav })
    assert.equal(first.json().msg, '基金 001557 的 2026-01-06 确认净值已更新')

    const repeated = await app.inject({ method: 'POST', url: syncUrl, headers })
    assert.equal(repeated.statusCode, 200, repeated.payload)
    assert.equal(repeated.json().data.status, 'unchanged')
    assert.equal(repeated.json().msg, '基金 001557 的 2026-01-06 确认净值无变化')

    const detail = await app.inject({ url: '/api/assets/001557', headers })
    const { nav, navDate, navSource, value, holdingProfit } = detail.json().data.position
    assert.deepEqual({ nav, navDate, navSource, value, holdingProfit }, {
        nav: 1.20, navDate: '2026-01-06', navSource: 'confirmed', value: 120, holdingProfit: 19
    })
})

test('采集端无数据或暂时失败时保留上次确认净值', async () => {
    const collect = vi.fn()
        .mockResolvedValueOnce(Response.json({ quote: confirmedNav }))
        .mockResolvedValueOnce(Response.json({ quote: null }))
        .mockResolvedValueOnce(Response.json({ message: 'upstream unavailable' }, { status: 502 }))
    vi.stubGlobal('fetch', (url: string | URL) => (
        String(url) === collectorUrl ? collect() : new Response('var r = [["001557","JS","嘉实低价策略股票"]];')
    ))
    const app = await buildLedger()
    const saved = await app.inject({ method: 'POST', url: syncUrl, headers })
    assert.equal(saved.statusCode, 200, saved.payload)

    const missing = await app.inject({ method: 'POST', url: syncUrl, headers })
    assert.equal(missing.statusCode, 200, missing.payload)
    assert.equal(missing.json().data.status, 'no_data')
    assert.equal(missing.json().msg, '暂未获取到基金 001557 的确认净值')

    const failed = await app.inject({ method: 'POST', url: syncUrl, headers })
    assert.equal(failed.statusCode, 502, failed.payload)
    assert.equal(failed.json().code, 502)
    assert.equal(failed.json().errorCode, 'FUND_NAV_COLLECTOR_UNAVAILABLE')

    const assets = await app.inject({ url: '/api/assets', headers })
    assert.equal(assets.json().data.positions[0].navDate, confirmedNav.navDate)
    assert.equal(assets.json().data.totalValue, 120)
})
