import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

test('精确匹配目录代码，复用账本名称并处理目录无结果', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'fund-test-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'fund-test-token')
    const fetchCatalog = vi.fn(async () => new Response('var r = [["001557","TH","天弘中证500指数增强C"]];'))
    vi.stubGlobal('fetch', fetchCatalog)
    const app = await build()
    const headers = { authorization: 'Bearer fund-test-token' }
    const match = await app.inject({ url: '/api/funds/001557/name', headers })
    assert.equal(match.statusCode, 200)
    assert.equal(match.json().data.fundName, '天弘中证500指数增强C')
    assert.equal(match.json().msg, '已从基金目录查询到基金 001557 的名称')

    const missing = await app.inject({ url: '/api/funds/001558/name', headers })
    assert.equal(missing.statusCode, 404)
    assert.equal(missing.json().code, 404)
    assert.equal(missing.json().errorCode, 'FUND_NOT_FOUND')

    const saved = await app.inject({
        method: 'POST', url: '/api/trades', headers,
        payload: { fundCode: '001558', fundName: '手填名称', type: 'buy', date: '2026-01-05', shares: 1, nav: 1, fee: 0 },
    })
    assert.equal(saved.statusCode, 201, saved.payload)
    const recorded = await app.inject({
        method: 'POST', url: '/api/trades', headers,
        payload: { fundCode: '001557', fundName: '3421', type: 'buy', date: '2026-01-05', shares: 1, nav: 1, fee: 0 },
    })
    assert.equal(recorded.statusCode, 201, recorded.payload)
    assert.equal(recorded.json().data.fundName, '3421')
    const fromCatalog = await app.inject({ url: '/api/funds/001557/name', headers })
    assert.equal(fromCatalog.json().data.fundName, '天弘中证500指数增强C')
    const fromLedger = await app.inject({ url: '/api/funds/001558/name', headers })
    assert.equal(fromLedger.json().data.fundName, '手填名称')
    assert.equal(fetchCatalog.mock.calls.length, 1)
})

test('目录请求失败时返回可手填的错误提示', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'fund-test-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'fund-test-token')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('连接失败')))
    const app = await build()
    const response = await app.inject({
        url: '/api/funds/001557/name',
        headers: { authorization: 'Bearer fund-test-token' },
    })
    assert.equal(response.statusCode, 503)
    assert.equal(response.json().code, 503)
    assert.equal(response.json().errorCode, 'FUND_CATALOG_UNAVAILABLE')
    assert.match(response.json().msg, /手动填写/)
    const headers = { authorization: 'Bearer fund-test-token' }
    const saved = await app.inject({
        method: 'POST', url: '/api/trades', headers,
        payload: { fundCode: '001557', fundName: '账本名称', type: 'buy', date: '2026-01-05', shares: 1, nav: 1, fee: 0 },
    })
    assert.equal(saved.statusCode, 201, saved.payload)
    const fromLedger = await app.inject({ url: '/api/funds/001557/name', headers })
    assert.equal(fromLedger.json().data.fundName, '账本名称')
    assert.equal(fromLedger.json().msg, '已从账本交易记录查询到基金 001557 的名称')
    const assets = await app.inject({ url: '/api/assets', headers })
    assert.equal(assets.json().data.positions[0].fundName, '账本名称')
    assert.equal(assets.json().data.positions[0].displayFundName, undefined)
})
