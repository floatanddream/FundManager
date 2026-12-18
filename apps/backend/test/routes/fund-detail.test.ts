import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'

afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
})

test('基金详情读取本地行情与主题，档案更新在后台启动', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'detail-test')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'detail-test-token')
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://collector.test')
    const app = await build()
    const store = app.catalogStore
    await store.upsertFunds([{
        fundCode: '011609', fundName: '易方达上证科创50联接C', fundType: '指数型-股票',
        pinyin: null, pinyinAbbr: null
    }])
    await store.upsertQuotes([{
        fundCode: '011609', navDate: '2026-12-11', nav: 1.05, cumulativeNav: 1.2,
        dailyChangePercent: 0.5, source: 'open'
    }])
    store.upsertTags([{ tagCode: 'BK000239', tagName: '第三代半导体', category: 'concept' }])
    store.replaceTagFunds('BK000239', ['011609'])
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })))

    const response = await app.inject({
        url: '/api/funds/011609',
        headers: { authorization: 'Bearer detail-test-token' }
    })
    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json().data.basic, {
        fundCode: '011609', fundName: '易方达上证科创50联接C', fundType: '指数型-股票'
    })
    assert.equal(response.json().data.quote.nav, 1.05)
    assert.deepEqual(response.json().data.tags.concepts, [{ tagCode: 'BK000239', tagName: '第三代半导体' }])
    assert.equal(response.json().data.holding.isHeld, false)

    const missing = await app.inject({
        url: '/api/funds/999999',
        headers: { authorization: 'Bearer detail-test-token' }
    })
    assert.equal(missing.statusCode, 404)
})
