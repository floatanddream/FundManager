import assert from 'node:assert/strict'
import { test, vi } from 'vitest'
import { build } from '../helper'

test('采集器离线时，通过拼音和行业查询本地基金，缺少净值的基金排在最后', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'fund-search-test')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'fund-search-test-token')
    const fetch = vi.fn().mockRejectedValue(new Error('采集器离线'))
    vi.stubGlobal('fetch', fetch)
    try {
        const app = await build()
        const store = app.catalogStore
        const fund = { fundType: '股票型', pinyin: null, pinyinAbbr: 'JSDJCLGP' }
        await store.upsertFunds([
            { ...fund, fundCode: '001577', fundName: '嘉实低价策略股票' },
            { ...fund, fundCode: '001558', fundName: '嘉实低价策略股票C', pinyinAbbr: 'JSDJCLGPC' },
        ])
        await store.upsertQuotes([{
            fundCode: '001577', navDate: '2026-12-11', nav: 2.685, cumulativeNav: null, dailyChangePercent: 0.49, source: 'open',
        }])
        store.upsertTags([{ category: 'industry', tagCode: 'BK000054', tagName: '半导体' }])
        store.replaceTagFunds('BK000054', ['001577', '001558'])
        const response = await app.inject({
            url: '/api/funds?keyword=jsdjclgp&industries=BK000054&sortBy=nav',
            headers: { authorization: 'Bearer fund-search-test-token' },
        })
        assert.equal(response.statusCode, 200)
        const { items, total } = response.json().data
        assert.equal(total, 2)
        assert.equal(items[0].fundCode, '001577')
        assert.equal(items[1].nav, null)
        assert.equal(fetch.mock.calls.length, 0)
    } finally {
        vi.unstubAllGlobals()
        vi.unstubAllEnvs()
    }
})
