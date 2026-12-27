import assert from 'node:assert/strict'
import type { ProfitTrendResponse } from '@fundmanager/contracts'
import { afterEach, test, vi } from 'vitest'
import { syncIntradayEstimates } from '../../src/funds/intraday-estimates.js'
import { build } from '../helper'

const fundCode = '001577'
const headers = { authorization: 'Bearer trend-test' }
const path = '/api/assets/001577/trend'
const tradeDate = '2026-12-11'

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.useRealTimers()
})

test('今日估算使用前日确认基准，确认后替换估值，切换粒度保留区间收益', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'trend-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'trend-test')
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://collector.test')
    vi.setSystemTime(new Date('2026-12-11T05:47:00.000Z'))
    const quotes = [
        { fundCode, navDate: '2026-12-10', nav: 1.1 },
        { fundCode, navDate: tradeDate, nav: 1.24 }
    ]
    const estimates = [
        { fundCode, tradeDate, estimatedAt: '2026-12-11T05:43:00.000Z', nav: 1.2, changePercent: 9.09 },
        { fundCode, tradeDate, estimatedAt: '2026-12-11T05:45:00.000Z', nav: 1.25, changePercent: 13.64 }
    ]
    vi.stubGlobal('fetch', async (url: URL) => {
        if (url.pathname.endsWith('/confirmed-nav')) return Response.json({ quote: quotes.shift() })
        return Response.json({ estimates: { [fundCode]: estimates.shift() } })
    })
    const app = await build()
    const trend = async (query: string): Promise<ProfitTrendResponse> => {
        const response = await app.inject({ url: path + query, headers })
        assert.equal(response.statusCode, 200, response.body)
        assert.equal(response.json().code, 200)
        return response.json().data
    }
    const sync = async () => {
        const response = await app.inject({ method: 'POST', url: '/api/funds/001577/nav/sync', headers })
        assert.equal(response.statusCode, 200, response.body)
    }
    const purchase = await app.inject({
        method: 'POST', url: '/api/trades', headers,
        payload: { fundCode, fundName: '嘉实低价策略股票', date: '2026-12-10', type: 'buy', shares: 100, nav: 1.1, fee: 1 }
    })
    assert.equal(purchase.json().code, 201)
    await sync()
    assert.equal((await trend('?period=today')).source, 'unavailable')
    for (const expected of [[10], [10, 15]]) {
        await syncIntradayEstimates(app.ledgerStore, 'http://collector.test', [fundCode], tradeDate, new AbortController().signal, app.log)
        const today = await trend('?period=today')
        assert.equal(today.source, 'estimated')
        assert.deepEqual(today.points.map((point) => point.dailyProfit), expected)
        assert.equal(today.totalProfit, -1)
    }
    await sync()
    const confirmed = await trend('?period=today')
    assert.deepEqual([confirmed.source, confirmed.points.length, confirmed.periodProfit], ['confirmed', 1, 14])
    const all = await trend('')
    assert.deepEqual(all.points.map((point) => point.totalProfit), [-1, 13])
    for (const interval of ['week', 'month', 'year']) {
        const history = await trend('?period=1w&interval=' + interval)
        assert.deepEqual(history.points, [all.points.at(-1)])
        assert.equal(history.periodProfit, 13)
    }
    assert.equal((await trend('?period=1y')).periodProfit, 13)
    const firstDay = await trend('?period=custom&startDate=2026-12-10&endDate=2026-12-10')
    assert.deepEqual([firstDay.periodProfit, firstDay.totalProfit], [-1, 13])
    const reversed = await app.inject({ url: path + '?period=custom&startDate=2026-12-11&endDate=2026-12-10', headers })
    assert.deepEqual([reversed.statusCode, reversed.json().code], [400, 400])
})
