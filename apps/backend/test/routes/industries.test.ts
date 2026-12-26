import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import type { AssetIndustriesResponse } from '@fundmanager/contracts'
import { build } from '../helper'

const headers = { authorization: 'Bearer industry-test' }
const url = '/api/assets/industries'

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

test('不同报告期的持仓按市值合并行业，缺少报告的基金仍计入分母，清仓不再参与', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'industry-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'industry-test')
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://collector.test')
    vi.stubGlobal('fetch', async (input: URL | string) => {
        const path = new URL(input).pathname
        if (!path.endsWith('/industries')) return new Response(null, { status: 503 })
        return Response.json(path.includes('001577')
            ? { reportDate: '2026-09-30', industries: [{ name: '制造业', weight: 50 }, { name: '金融业', weight: 20 }] }
            : { reportDate: '2026-06-30', industries: [{ name: '制造业', weight: 20 }, { name: '金融业', weight: 30 }] })
    })
    const app = await build()
    const trade = async (fundCode: string, shares: number, type: 'buy' | 'sell') => {
        const response = await app.inject({
            method: 'POST', url: '/api/trades', headers,
            payload: { type, fundCode, fundName: fundCode, shares, nav: 1, date: '2026-12-10', fee: 0 }
        })
        assert.equal(response.statusCode, 201, response.body)
    }
    const portfolio = async (): Promise<AssetIndustriesResponse> => {
        const response = await app.inject({ url, headers })
        assert.equal(response.statusCode, 200, response.body)
        return response.json().data
    }

    assert.equal((await portfolio()).unknownWeight, 0)
    await trade('001577', 6000, 'buy')
    await trade('001557', 4000, 'buy')
    for (const fundCode of ['001577', '001557']) {
        const response = await app.inject({ url: '/api/funds/' + fundCode + '/industries', headers })
        assert.equal(response.statusCode, 200, response.body)
        assert.equal(response.json().data.fundCode, fundCode)
        if (fundCode === '001577') assert.equal((await portfolio()).coverage, 42)
    }

    const data = await portfolio()
    assert.deepEqual([data.totalValue, data.coverage, data.unknownValue, data.unknownWeight], [10000, 62, 3800, 38])
    assert.deepEqual(data.industries.map(({ name, value, weight }) => [name, value, weight]), [
        ['制造业', 3800, 38], ['金融业', 2400, 24]
    ])
    assert.deepEqual(data.industries[0].funds.map((fund) => fund.value), [3000, 800])
    await trade('001557', 4000, 'sell')
    const afterSale = await portfolio()
    assert.deepEqual([afterSale.totalValue, afterSale.coverage, afterSale.funds.length], [6000, 70, 1])
})

test('单基金无披露时返回空值，采集服务失败时返回明确错误', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'industry-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'industry-test')
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://collector.test')
    const app = await build()
    const request = { url: '/api/funds/001577/industries', headers }
    vi.stubGlobal('fetch', async () => Response.json({ reportDate: null, industries: [] }))
    const empty = await app.inject(request)
    assert.equal(empty.statusCode, 200, empty.body)
    assert.equal(empty.json().data, null)

    vi.stubGlobal('fetch', async () => new Response(null, { status: 502 }))
    const failed = await app.inject(request)
    assert.equal(failed.statusCode, 502, failed.body)
    assert.equal(failed.json().errorCode, 'INDUSTRY_FETCH_FAILED')
})

test('穿透只用所选报告，未匹配股票保留在分母，现金与股票之和可超过净值', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'industry-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'industry-test')
    vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }))
    const app = await build()
    const fundCode = '001577'
    await app.catalogStore.upsertFunds([{ fundCode, fundName: '示例基金', fundType: '股票型', pinyin: null, pinyinAbbr: null }])
    const purchase = await app.inject({
        url: '/api/trades', method: 'POST', headers,
        payload: { fundCode, fundName: '示例基金', type: 'buy', date: '2026-12-10', shares: 1000, nav: 1, fee: 0 }
    })
    assert.equal(purchase.statusCode, 201)
    const june = '2026-06-30'
    const september = '2026-09-30'
    const stock = { name: '甲', code: '600001', industry: '半导体', weight: 5 }
    app.ledgerStore!.savePortfolio(fundCode, {
        allocations: [
            { reportDate: june, stock: 9, bond: 80, cash: 11 },
            { reportDate: september, stock: 85.27, bond: 0, cash: 16.65 }
        ],
        reports: [
            { reportDate: june, full: true, stocks: [stock, { name: '乙', code: '00700', industry: null, weight: 4 }] },
            { reportDate: september, full: false, stocks: [{ ...stock, industry: '消费电子', weight: 6 }] }
        ]
    })
    const full = (await app.inject({ url: url + '?view=full', headers })).json().data
    const latest = (await app.inject({ url: url + '?view=latest', headers })).json().data
    assert.deepEqual([full.coverage, full.industries[0].name, full.funds[0].reportDate], [5, '半导体', june])
    assert.deepEqual([latest.coverage, latest.industries[0].name, latest.funds[0].reportDate], [6, '消费电子', september])
    const allocation = (await app.inject({ url: '/api/assets/allocation', headers })).json().data
    assert.equal(allocation.items.at(-1).weight, -1.92)
})
