import { afterEach, expect, test, vi } from 'vitest'
import { build } from '../helper'

const url = '/api/assets/overlap'
const headers = { authorization: 'Bearer overlap-test' }
const user = 'overlap-owner'

afterEach(() => {
    vi.unstubAllEnvs()
})

async function setup() {
    vi.stubEnv('FUND_LEDGER_USER_ID', user)
    vi.stubEnv('FUND_LEDGER_TOKEN', 'overlap-test')
    return build()
}

test('重叠接口只读取认证账本，拒绝指定用户或非持仓范围', async () => {
    const app = await setup()
    app.ledgerStore.createTrade('other', {
        fundCode: '001577', fundName: '甲', type: 'buy', date: '2026-10-09', shares: 100, fee: 0, nav: 1
    })
    expect((await app.inject({ url, headers })).json().data).toMatchObject({ view: 'full', fundCount: 0, stocks: [] })
    expect((await app.inject({ url })).statusCode).toBe(401)
    expect((await app.inject({ url: url + '?view=official', headers })).statusCode).toBe(400)
    expect((await app.inject({ url: url + '?userId=other', headers })).statusCode).toBe(400)
    vi.stubEnv('FUND_LEDGER_TOKEN', '')
    expect((await app.inject({ url, headers })).statusCode).toBe(503)
})

test('完整持仓不混入季报，最新披露可跨期匹配未分类股票', async () => {
    const app = await setup()
    const store = app.ledgerStore
    const buy = (fundCode: string, shares: number) => store.createTrade(user, {
        fundCode, fundName: fundCode, type: 'buy', date: '2026-10-09', shares, fee: 0, nav: 1
    })
    await app.catalogStore.upsertFunds([
        { fundCode: '001577', fundName: '基金甲', fundType: '股票型', pinyin: null, pinyinAbbr: null },
        { fundCode: '011609', fundName: '乙ETF联接C', fundType: '指数型', pinyin: null, pinyinAbbr: null }
    ])
    buy('001577', 5000)
    buy('001577', 1000)
    buy('011609', 4000)
    const stock = { code: '300750', name: '宁德时代', industry: null }
    store.savePortfolio('001577', {
        allocations: [{ reportDate: '2026-06-30', stock: 5, bond: 0, cash: 95 }],
        reports: [{ reportDate: '2026-06-30', full: true, stocks: [{ ...stock, weight: 5 }] }]
    })
    store.savePortfolio('011609', {
        allocations: [{ reportDate: '2026-09-30', stock: 3, bond: 0, cash: 2 }],
        reports: [{ reportDate: '2026-09-30', full: false, stocks: [{ ...stock, weight: 2 }] }]
    })
    const full = (await app.inject({ url, headers })).json()
    expect(full).toMatchObject({ code: 200, errorCode: null, data: { totalValue: 10000, comparableFundCount: 1, stocks: [] } })
    expect(full.data.funds).toContainEqual(expect.objectContaining({ fundCode: '011609', scope: 'missing', isFeeder: true }))
    const latest = (await app.inject({ url: url + '?view=latest', headers })).json().data
    expect(latest).toMatchObject({
        fundCount: 2, mixedReportDates: true, overlapCount: 1,
        stocks: [{
            stockCode: '300750', industry: null, estimatedValue: 380, weight: 3.8,
            contributions: [{ estimatedValue: 300, stockWeight: 5 }, { estimatedValue: 80, stockWeight: 2 }]
        }]
    })
    expect(latest.funds).toEqual([
        expect.objectContaining({ fundCode: '001577', unmatchedReasons: [], unclassifiedStockCount: 1 }),
        expect.objectContaining({ fundCode: '011609', unmatchedReasons: [], unclassifiedStockCount: 1 })
    ])
    buy('000198', 100)
    store.savePortfolio('000198', { allocations: [{ reportDate: '2026-09-30', stock: 0, bond: 30, cash: 70 }], reports: [] })
    const updated = (await app.inject({ url, headers })).json().data
    expect(updated.funds).toContainEqual(expect.objectContaining({ fundCode: '000198', scope: 'noStocks', reportDate: '2026-09-30' }))
})

test('披露详情区分基金类型缺失、市场未知和非六位代码', async () => {
    const app = await setup()
    const store = app.ledgerStore
    await app.catalogStore.upsertFunds([
        { fundCode: '001577', fundName: '境外基金', fundType: 'QDII', pinyin: null, pinyinAbbr: null },
        { fundCode: '011609', fundName: '境内基金', fundType: '股票型', pinyin: null, pinyinAbbr: null }
    ])
    const date = '2026-09-30'
    for (const code of ['001577', '011609', '000198']) {
        store.createTrade(user, { fundCode: code, fundName: code, type: 'buy', date: '2026-10-09', shares: 100, fee: 0, nav: 1 })
        store.savePortfolio(code, {
            allocations: [{ reportDate: date, stock: 10, bond: 0, cash: 90 }],
            reports: [{
                reportDate: date, full: false,
                stocks: [
                    { code: '300750', name: '宁德时代', weight: 5, industry: '电池', market: 'CN' },
                    { code: '00700', name: '腾讯控股', weight: 5, industry: null, market: 'unknown' }
                ]
            }]
        })
    }
    const response = await app.inject({ url: url + '?view=latest', headers })
    expect(response.statusCode).toBe(200)
    const funds = response.json().data.funds
    const industries = await app.inject({ url: '/api/assets/industries?view=latest', headers })
    expect(industries.json().data.industries).toMatchObject([{ name: '电池', value: 5, funds: [{ fundCode: '011609' }] }])
    expect(funds.find((fund: { fundCode: string }) => fund.fundCode === '001577')).toMatchObject({
        scope: 'partial', unmatchedStockCount: 2,
        unmatchedReasons: expect.arrayContaining([{ reason: 'unknownMarket', count: 1 }, { reason: 'invalidCode', count: 1 }])
    })
    expect(funds.find((fund: { fundCode: string }) => fund.fundCode === '000198')).toMatchObject({
        unmatchedStockCount: 2,
        unmatchedReasons: expect.arrayContaining([{ reason: 'missingFundType', count: 1 }, { reason: 'invalidCode', count: 1 }])
    })
})
