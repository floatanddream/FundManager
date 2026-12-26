import assert from 'node:assert/strict'
import type { ApiSuccess, AssetAnalysisResponse } from '@fundmanager/contracts'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'

const headers = { authorization: 'Bearer analysis-test' }
const url = '/api/assets/analysis'
const first = '2026-12-07'
const second = '2026-12-08'
const third = '2026-12-09'
const user = 'analysis-owner'

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.useRealTimers()
})

// 仅向测试助手创建的内存账本填入流水，避免依赖采集服务和实盘日期。
async function setup() {
    vi.stubEnv('FUND_LEDGER_USER_ID', user)
    vi.stubEnv('FUND_LEDGER_TOKEN', 'analysis-test')
    vi.setSystemTime(new Date(third + 'T13:00:00Z'))
    const app = await build()
    const store = app.ledgerStore!
    const buy = (fundCode: string, shares: number, owner = user) => {
        store.createTrade(owner, { fundCode, fundName: fundCode, type: 'buy', date: first, shares, fee: 0, nav: 1 })
    }
    const query = async (suffix = '') => {
        const response = await app.inject({ url: url + suffix, headers })
        assert.equal(response.statusCode, 200, response.body)
        const body: ApiSuccess<AssetAnalysisResponse> = response.json()
        assert.equal(body.code, 200)
        assert.equal(body.errorCode, null)
        return body.data
    }
    return { app, store, buy, query }
}

test('持仓分析按认证身份隔离账本，校验周期并保留原单基金路由', async () => {
    const { app, buy, query } = await setup()
    buy('001557', 1000, 'another-owner')
    assert.deepEqual(await query(), {
        period: '1m', status: 'empty', fundCount: 0, baselineDate: null, endDate: null,
        returnPercent: null, maxDrawdown: null, issues: [], totalProfit: null, cashFlow: null, contributions: []
    })
    assert.equal((await app.inject({ url, headers: {} })).statusCode, 401)
    assert.equal((await app.inject({ url: url + '?period=1w', headers })).statusCode, 400)
    assert.equal((await app.inject({ url: url + '?userId=another-owner', headers })).statusCode, 400)
    const detail = await app.inject({ url: '/api/assets/001557', headers })
    assert.equal(detail.statusCode, 404)
    assert.equal(detail.json().errorCode, 'FUND_NOT_FOUND')
    vi.stubEnv('FUND_LEDGER_TOKEN', '')
    assert.equal((await app.inject({ url, headers })).statusCode, 503)
})

test('持仓分析以共同确认日计价，延迟时保留指标，补齐后按新日期计算', async () => {
    const { store, buy, query } = await setup()
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    buy('001557', 800)
    buy('001577', 200)
    store.saveNavHistory('001557', [
        { navDate: first, nav: 1, source: 'confirmed' },
        { navDate: second, nav: 1.1, source: 'confirmed' },
        { navDate: third, nav: 1.1, source: 'confirmed' }
    ])
    store.saveNavHistory('001577', [
        { navDate: first, nav: 1, source: 'confirmed' },
        { navDate: second, nav: 0.9, source: 'confirmed' }
    ])
    const { contributions, cashFlow, ...summary } = await query('?period=3m')
    assert.deepEqual(cashFlow, { openingValue: 0, closingValue: 1060, buyAmount: 1000, sellAmount: 0, cashDividend: 0 })
    assert.deepEqual(contributions.map(row => [row.fundCode, row.profit, row.returnPercent]), [['001557', 80, 10], ['001577', -20, -10]])
    assert.deepEqual(summary, {
        period: '3m', status: 'ready', fundCount: 2, baselineDate: first, endDate: second,
        returnPercent: 6, maxDrawdown: 0, totalProfit: 60, issues: [{ reason: 'delayed_nav', fundCode: '001577', date: third }]
    })
    store.saveNavHistory('001577', [{ navDate: third, nav: 0.8, source: 'confirmed' }])
    const { cashFlow: totals, contributions: rows, ...updated } = await query('?period=1y')
    assert.equal(totals?.closingValue, 1040)
    assert.deepEqual(rows.map(row => row.profit), [80, -40])
    assert.deepEqual(updated, {
        totalProfit: 40,
        period: '1y', status: 'ready', fundCount: 2, baselineDate: first, endDate: third,
        returnPercent: 4, maxDrawdown: -1.89, issues: []
    })
    assert.equal(fetch.mock.calls.length, 0)
})

test('持仓分析不以成交净值兜底，缺数时保留空值和原因', async () => {
    const { store, buy, query } = await setup()
    buy('001557', 1000)
    const result = await query()
    assert.equal(result.status, 'incomplete')
    assert.equal(result.returnPercent, null)
    assert.equal(result.maxDrawdown, null)
    assert.equal(result.totalProfit, null)
    assert.equal(result.cashFlow, null)
    assert.deepEqual(result.contributions, [])
    assert.deepEqual(result.issues, [{ reason: 'no_common_date', fundCode: '001557', date: first }])
    store.saveNavHistory('001557', [
        { navDate: first, nav: 1, source: 'confirmed' },
        { navDate: third, nav: 1.1, source: 'confirmed' }
    ])
    const gap = await query()
    assert.equal(gap.status, 'incomplete')
    assert.deepEqual(gap.issues, [{ reason: 'calendar_unavailable', fundCode: '001557', date: second }])
})

test('已清仓和未来建仓的基金不参与期间分析，其他基金缺基准时不缩短区间', async () => {
    const { store, buy, query } = await setup()
    buy('001557', 100)
    store.createTrade(user, {
        fundCode: '001557', fundName: '已清仓', date: second, type: 'sell', shares: 100, nav: 1.1, fee: 0
    })
    store.createTrade(user, {
        fundCode: '001577', fundName: '历史持仓', date: '2026-10-09', type: 'buy', shares: 100, nav: 1, fee: 0
    })
    store.createTrade(user, {
        fundCode: '000001', fundName: '未来交易', date: '2026-12-10', type: 'buy', shares: 100, nav: 1, fee: 0
    })
    store.saveNavHistory('001577', [
        { navDate: second, nav: 1.2, source: 'confirmed' },
        { navDate: third, nav: 1.3, source: 'confirmed' }
    ])
    const result = await query()
    assert.equal(result.fundCount, 1)
    assert.equal(result.status, 'incomplete')
    assert.equal(result.baselineDate, null)
    assert.deepEqual(result.issues, [{ reason: 'missing_baseline', fundCode: '001577', date: null }])
})
