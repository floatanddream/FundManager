import { afterEach, expect, test, vi } from 'vitest'
import { build } from '../helper'

const headers = { authorization: 'Bearer portfolio-test' }
const url = '/api/funds/001577/portfolio'
const reportDate = '2025-06-30'
const allocations = [{ reportDate, stock: 8, bond: null, cash: 90 }]
const stocks = [{ code: '601318', name: '中国平安', weight: 8, industry: null, market: 'CN' }]

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

async function setup() {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'portfolio')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'portfolio-test')
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://collector.test')
    const app = await build()
    await app.catalogStore.upsertFunds([{
        fundCode: '001577', fundName: '嘉实低价策略股票', fundType: '股票型', pinyin: null, pinyinAbbr: null,
    }])
    return app
}

test('未持有基金首次查询合并采集，行业超时仍可查明细，重试后补齐分类', async () => {
    const app = await setup()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const source = vi.fn()
        .mockResolvedValueOnce(Response.json({ allocations, reports: [{ reportDate, full: true, stocks }], retryIndustries: true }))
        .mockResolvedValueOnce(new Response(null, { status: 502 }))
        .mockResolvedValueOnce(Response.json({
            allocations, reports: [{ reportDate, full: true, stocks: [{ ...stocks[0], industry: '保险Ⅱ' }] }],
        }))
    vi.stubGlobal('fetch', source)
    const get = async () => (await app.inject({ url, headers })).json().data
    const [first] = await Promise.all([get(), get()])
    expect(first.refreshing).toBe(true)
    await app.fundPortfolios.refresh('001577')
    expect(source).toHaveBeenCalledTimes(1)
    const partial = await get()
    expect(partial.status).toBe('partial')
    expect(partial.allocations[0].bond).toBeNull()
    expect(partial.reports[0].stocks).toEqual(stocks)
    await vi.advanceTimersByTimeAsync(60_000)
    expect((await get()).reports).toEqual(partial.reports)
    await vi.advanceTimersByTimeAsync(180_000)
    const ready = await get()
    expect(ready.status).toBe('ready')
    expect(ready.reports[0].stocks[0].industry).toBe('保险Ⅱ')
    const summary = (await app.inject({ url: url + '/summary', headers })).json().data
    expect(summary.industries).toMatchObject([{
        reportDate, coverage: 8, industries: [{ name: '保险Ⅱ', weight: 8, stocks: [{ code: '601318' }] }],
    }])
    expect(summary.allocations[0].other).toBeNull()
    expect(summary.topHoldings[0].total).toBe(8)
    expect(source).toHaveBeenCalledTimes(3)
})

test('未登录或基金不存在时不触发公开持仓采集', async () => {
    const app = await setup()
    const source = vi.fn()
    vi.stubGlobal('fetch', source)
    expect((await app.inject({ url })).statusCode).toBe(401)
    expect((await app.inject({ url: url + '/summary' })).statusCode).toBe(401)
    expect((await app.inject({ url: '/api/funds/999999/portfolio/summary', headers })).statusCode).toBe(404)
    expect((await app.inject({ url: '/api/funds/999999/portfolio', headers })).statusCode).toBe(404)
    expect(source).not.toHaveBeenCalled()
})
