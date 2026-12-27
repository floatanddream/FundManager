import { afterEach, expect, test, vi } from 'vitest'
import { syncIntradayEstimates } from '../../src/funds/intraday-estimates.js'
import { build } from '../helper'

const fundCode = '011609'
const fundName = '易方达上证科创50联接C'
const headers = { authorization: 'Bearer alerts-test' }
const fund = '/api/alerts/funds/' + fundCode
const rules = '/api/alerts/rules'
const tradeDate = '2026-12-25'
const quote = { fundCode, tradeDate, estimatedAt: tradeDate + 'T02:00:00.000Z', nav: 1.653, changePercent: 3.31 }

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
})

async function setup() {
    vi.stubEnv('FUND_LEDGER_TOKEN', 'alerts-test')
    vi.stubEnv('FUND_LEDGER_USER_ID', 'first')
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://alerts.test')
    vi.setSystemTime(new Date(tradeDate + 'T02:00:10Z'))
    const fetchQuote = vi.fn(async () => Response.json({ estimate: quote }))
    vi.stubGlobal('fetch', async (url: URL) => String(url).includes('/trading-days')
        ? Response.json({ dates: ['2026-12-24', tradeDate] }) : fetchQuote())
    const app = await build()
    await app.catalogStore.upsertFunds([{ fundCode, fundName, fundType: '联接', pinyin: null, pinyinAbbr: null }])
    const refresh = () => app.inject({ method: 'POST', url: fund + '/refresh', headers })
    const create = (condition: string, threshold: number) => app.inject({
        method: 'POST', url: rules, headers, payload: { fundCode, condition, threshold }
    })
    return { app, refresh, create, fetchQuote }
}

test('手动刷新后定时采集返回同一报价，只匹配一次开启的规则', async () => {
    const { app, refresh, create, fetchQuote } = await setup()
    await create('navBelow', 1.6)
    vi.setSystemTime(new Date(tradeDate + 'T02:01:10Z'))
    const estimate = { ...quote, nav: 1.6, estimatedAt: tradeDate + 'T02:01:00.000Z' }
    fetchQuote.mockResolvedValueOnce(Response.json({ estimate }))
    expect((await refresh()).json().data.status).toBe('updated')
    fetchQuote.mockResolvedValueOnce(Response.json({ estimates: { [fundCode]: estimate } }))
    const failed = await syncIntradayEstimates(
        app.ledgerStore, 'http://alerts.test', [fundCode], tradeDate, new AbortController().signal, app.log, '2026-12-24'
    )
    expect(failed).toBe(false)
    const history = await app.inject({ url: '/api/alerts/history', headers })
    expect(history.json().data).toMatchObject({
        total: 1, items: [{ fundCode, fundName, actualValue: 1.6, threshold: 1.6, marketTime: estimate.estimatedAt, readAt: null }]
    })
    expect((await app.inject({ url: rules, headers })).json().data[0].enabled).toBe(false)
})

test('未持有基金可并发刷新，后续刷新不改相对预警基准，换账本只共享行情', async () => {
    const { app, refresh, create, fetchQuote } = await setup()
    app.ledgerStore.saveConfirmedNav(fundCode, { nav: 1.6, navDate: '2026-12-24', source: 'confirmed' })
    const responses = await Promise.all([refresh(), refresh()])
    expect(responses.map((res) => res.json().data.status).sort()).toEqual(['cached', 'updated'])
    expect(fetchQuote).toHaveBeenCalledTimes(1)
    const summary = responses[0].json().data.summary
    expect(summary.position).toBeNull()
    expect(summary.intradaySupported).toBe(true)
    expect(summary.previousNav).toEqual({ navDate: '2026-12-24', nav: 1.6 })
    expect(summary.dailyChangePercent).toBeCloseTo(3.3125)
    const rule = (await create('relativeDrop', 3)).json().data
    expect(rule.baseline.nav).toBe(1.653)
    vi.setSystemTime(new Date(tradeDate + 'T02:01:10Z'))
    fetchQuote.mockResolvedValueOnce(Response.json({ estimate: { ...quote, nav: 1.6, estimatedAt: tradeDate + 'T02:01:00.000Z' } }))
    const refreshed = (await refresh()).json().data.summary
    expect(refreshed.estimate.nav).toBe(1.6)
    expect(refreshed.rules[0].baseline).toEqual(rule.baseline)
    const reset = await app.inject({ method: 'PATCH', url: rules + '/' + rule.id, headers, payload: { resetBaseline: true } })
    expect(reset.json().data.baseline.nav).toBe(1.6)
    vi.stubEnv('FUND_LEDGER_USER_ID', 'second')
    expect((await refresh()).json().data.summary.rules).toEqual([])
    expect(fetchQuote).toHaveBeenCalledTimes(2)
    expect((await app.inject({ method: 'DELETE', url: rules + '/' + rule.id, headers })).statusCode).toBe(404)
})

test('缺估值时仍可管理两档价格规则，拒绝无基准、无持仓和非法阈值', async () => {
    const { app, create } = await setup()
    expect((await app.inject({ url: rules })).statusCode).toBe(401)
    expect((await create('navBelow', -1)).statusCode).toBe(400)
    for (const condition of ['relativeDrop', 'holdingLoss']) {
        const res = await create(condition, 3)
        expect(res.statusCode).toBeGreaterThanOrEqual(400)
        expect(res.statusCode).toBeLessThan(500)
    }
    const first = (await create('navBelow', 1.6)).json().data
    const second = (await create('navBelow', 1.55)).json().data
    expect(first.pauseReason).toBe('missingEstimate')
    expect(first.fundName).toBe(fundName)
    const url = rules + '/' + first.id
    const patch = await app.inject({ method: 'PATCH', url, headers, payload: { enabled: false, threshold: 1.59 } })
    expect(patch.json().data).toMatchObject({ enabled: false, threshold: 1.59 })
    expect((await app.inject({ method: 'DELETE', url, headers })).json().data).toEqual({ id: first.id })
    expect((await app.inject({ url: rules, headers })).json().data).toEqual([second])
})

test('持仓亏损依据确认净值，清仓后保留规则并暂停判断', async () => {
    const { app, create } = await setup()
    const trade = (type: string) => app.inject({
        method: 'POST', url: '/api/trades', headers,
        payload: { fundCode, fundName, type, date: '2026-12-24', shares: 100, nav: 1, fee: 0 }
    })
    expect((await trade('buy')).statusCode).toBe(201)
    app.ledgerStore.saveConfirmedNav(fundCode, { nav: 0.9, navDate: '2026-12-24', source: 'confirmed' })
    expect((await create('holdingLoss', 10)).json().data.pauseReason).toBeNull()
    const summary = (await app.inject({ url: fund, headers })).json().data
    expect(summary.position).toMatchObject({ shares: 100, cost: 100, value: 90 })
    expect(summary.position.returnPercent).toBeCloseTo(-10)
    expect((await trade('sell')).statusCode).toBe(201)
    expect((await app.inject({ url: rules, headers })).json().data[0]).toMatchObject({ enabled: true, pauseReason: 'noPosition' })
})

test('采集失败保留上次价格，过期和午休时暂停盘中规则', async () => {
    const { app, create, refresh, fetchQuote } = await setup()
    await refresh()
    await create('dailyDrop', 2)
    const read = async () => (await app.inject({ url: fund, headers })).json().data
    expect((await read()).rules[0].pauseReason).toBe('missingPreviousNav')
    vi.setSystemTime(new Date(tradeDate + 'T02:08:00Z'))
    fetchQuote.mockResolvedValueOnce(new Response(null, { status: 502 }))
    expect((await refresh()).statusCode).toBe(502)
    expect(await read()).toMatchObject({ estimateStatus: 'staleEstimate', estimate: { nav: 1.653 } })
    vi.setSystemTime(new Date(tradeDate + 'T04:00:00Z'))
    expect((await refresh()).json().data).toMatchObject({ status: 'closed', summary: { estimateStatus: 'marketClosed' } })
    expect(fetchQuote).toHaveBeenCalledTimes(2)
})
