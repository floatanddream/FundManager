import { afterEach, expect, test, vi } from 'vitest'
import { build } from '../helper'

const headers = { authorization: 'Bearer analysis-test' }
const path = '/api/funds/001557/'
const points = [null, -10, -10, 25, -2].map((changePercent, index) => ({
    date: '2026-01-0' + (5 + index), changePercent, nav: [1, 0.9, 0.81, 1.0125, 0.99225][index], cumulativeNav: null,
}))

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

async function setup() {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'analysis')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'analysis-test')
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://analysis.test')
    const app = await build()
    await app.catalogStore.upsertFunds([{
        fundCode: '001557', fundName: '天弘中证500指数增强C', fundType: '指数型-股票', pinyin: null, pinyinAbbr: null,
    }])
    const get = async (url: string) => {
        const response = await app.inject({ url, headers })
        expect(response.statusCode, response.payload).toBe(200)
        return response.json().data
    }
    return { app, get }
}

test('参考指数按共同日期对齐，周线保留日收益，刷新失败时仍能对比旧行情', async () => {
    const { get } = await setup()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-01-12T09:00:00Z'))
    const prices = [{ date: '2026-01-05', close: 100 }, { date: '2026-01-08', close: 101 }]
    const requests: URL[] = []
    vi.stubGlobal('fetch', async (url: URL) => {
        if (url.pathname.endsWith('/performance')) return Response.json({ points })
        requests.push(url)
        return requests.length === 1 ? Response.json({ code: '000905', points: prices }) : new Response(null, { status: 503 })
    })
    expect((await get('/api/indices')).items).toContainEqual({ code: '000905', name: '中证500' })
    const url = path + 'comparison?period=all&indexCode=000905'
    const weekly = await get(url + '&interval=week')
    expect(weekly.status).toBe('ready')
    expect(weekly.points).toEqual([
        { date: '2026-01-05', fundReturn: 0, indexReturn: 0, excess: 0 },
        { date: '2026-01-08', fundReturn: 1.25, indexReturn: 1, excess: 0.25 },
    ])
    expect((await get(url)).points).toEqual(weekly.points)
    expect(requests).toHaveLength(1)
    vi.setSystemTime(Date.now() + 2 * 3_600_000)
    const stale = await get(url)
    expect(requests[1].searchParams.get('start')).toBe('2026-01-08')
    expect(stale.status).toBe('stale')
    expect(stale.points).toEqual(weekly.points)
})

test('月线保留月内最大回撤和首次修复，自选截止日之前尚未修复', async () => {
    const { get } = await setup()
    vi.stubGlobal('fetch', async () => Response.json({ points }))
    const monthly = await get(path + 'drawdown?period=all&interval=month')
    expect(monthly.summary).toEqual({
        maximum: -19, current: -2, peakDate: '2026-01-05', troughDate: '2026-01-07',
        recoveryDate: '2026-01-08', declineDays: 2, recoveryDays: 1,
    })
    expect(monthly.points).toContainEqual({ date: '2026-01-07', drawdown: -19 })
    const early = await get(path + 'drawdown?period=custom&startDate=2026-01-06&endDate=2026-01-07')
    expect(early.summary.recoveryDate).toBeNull()
    expect(early.summary.current).toBe(-19)
})

test('交易标记只显示当前账本的申赎，价格和实付款与交易记录一致', async () => {
    const { app, get } = await setup()
    vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }))
    const payload = { fundCode: '001557', fundName: '天弘中证500指数增强C', type: 'buy', date: '2026-01-05', nav: 1.231, shares: 11, fee: 0.1 }
    const response = await app.inject({ method: 'POST', url: '/api/trades', headers, payload })
    expect(response.statusCode, response.payload).toBe(201)
    const markers = await get(path + 'trade-markers')
    expect(markers.items).toHaveLength(1)
    expect(markers.items[0].cashAmount).toBe(response.json().data.cashAmount)
    vi.stubEnv('FUND_LEDGER_USER_ID', 'other')
    expect((await get(path + 'trade-markers')).items).toHaveLength(0)
    expect((await app.inject({ url: path + 'trade-markers' })).statusCode).toBe(401)
})

test('定投按除息日确认应收分红，到账前不计为已收，测算不写入交易', async () => {
    const { app, get } = await setup()
    const dividends = [{ recordDate: '2026-01-06', exDate: '2026-01-07', paymentDate: '2026-01-09', cashPerShare: 0.09 }]
    vi.stubGlobal('fetch', async (url: URL) => Response.json(url.pathname.endsWith('/events')
        ? { fundCode: '001557', dividends, splits: [] } : { points }))
    const payload = {
        startDate: '2026-01-05', endDate: '2026-01-07', frequency: 'month', amount: 100, feeRate: 0, dividendMode: 'cash',
    }
    const response = await app.inject({ method: 'POST', url: path + 'dca/simulate', headers, payload })
    expect(response.statusCode, response.payload).toBe(200)
    const result = response.json().data
    expect(result).toMatchObject({ actualContributions: 1, invested: 100, dividends: 0, receivable: 9, value: 81, profit: -10 })
    expect((await get(path + 'trade-markers')).items).toHaveLength(0)
})
