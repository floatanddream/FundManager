import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { syncMarketTask } from '../../src/funds/catalog-sync'
import { build } from '../helper'

const collectorUrl = 'http://collector.test'
const signal = new AbortController().signal

afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
})

test('批量目录入库后采集器离线，交易录入仍可查询基金名称', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'catalog-test')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'catalog-test-token')
    const app = await build()
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ items: [{
        fundCode: '001577', fundName: '嘉实低价策略股票', fundType: '股票型', pinyin: null, pinyinAbbr: 'JSDJCLGP',
    }] }))
    vi.stubGlobal('fetch', fetch)
    await syncMarketTask('funds', app.catalogStore, collectorUrl, signal)
    const response = await app.inject({
        url: '/api/funds/001577/name',
        headers: { authorization: 'Bearer catalog-test-token' },
    })
    assert.equal(response.statusCode, 200)
    assert.equal(response.json().data.fundName, '嘉实低价策略股票')
    assert.equal(fetch.mock.calls.length, 1)
})

test('半导体标签后续分页采集失败时，原有关联仍可使用', async () => {
    const app = await build()
    const tagCode = 'BK000054'
    const store = app.catalogStore
    store.upsertTags([{ tagCode, tagName: '半导体', category: 'industry' }])
    store.replaceTagFunds(tagCode, ['007301'])
    const fundCodes = Array.from({ length: 500 }, (_, index) => String(100000 + index))
    vi.stubGlobal('fetch', vi.fn()
        .mockResolvedValueOnce(Response.json({ tagCode, page: 1, pageSize: 500, total: 1089, fundCodes }))
        .mockResolvedValueOnce(new Response(null, { status: 503 })))
    await assert.rejects(syncMarketTask('tag:' + tagCode, store, collectorUrl, signal), { retryable: true })
    assert.deepEqual(store.listTagFunds(tagCode), ['007301'])
})
