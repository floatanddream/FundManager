import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import type { ProfitHistoryRow } from '@fundmanager/contracts'
import { backfillNavHistory } from '../../src/funds/nav-history.js'
import { build } from '../helper'

const fund = { fundCode: '001577', fundName: '嘉实低价策略股票' }
const buy = { ...fund, type: 'buy', date: '2026-12-07', shares: 100, nav: 1, fee: 1 }
const path = '/api/assets/001577'

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

async function ledger(missingDate?: string) {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'history-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'history-test')
    const prices = [1, 1.1, 1.2, 1.3, 1.25].map((nav, index) => ({
        fundCode: fund.fundCode, navDate: '2026-12-' + String(index + 7).padStart(2, '0'), nav
    }))
    vi.stubGlobal('fetch', async (url: URL) => {
        if (url.pathname === '/v1/market/trading-days') return Response.json({ dates: prices.map((row) => row.navDate) })
        if (url.pathname === '/v1/funds/001577/nav-history') {
            const start = url.searchParams.get('startDate')!
            const end = url.searchParams.get('endDate')!
            return Response.json({ navs: prices.filter(({ navDate }) => navDate >= start && navDate <= end && navDate !== missingDate) })
        }
        return new Response('var r = [];')
    })
    const app = await build()
    const request = async (method: 'POST' | 'GET' | 'PATCH', url: string, payload?: object) => {
        const response = await app.inject({ method, url, payload, headers: { authorization: 'Bearer history-test' } })
        assert.ok(response.statusCode < 300, response.body)
        return response.json().data
    }
    const sync = async () => {
        const retry = await backfillNavHistory(app.ledgerStore, 'history-user', 'http://collector', '2026-12-11',
            new AbortController().signal, app.log)
        assert.equal(retry, false)
    }
    return { request, sync }
}

test('追加申购和部分赎回后每日收益剔除本金，区间查询保留之前的成本', async () => {
    const { request, sync } = await ledger()
    await request('POST', '/api/trades', buy)
    await request('POST', '/api/trades', { ...buy, date: '2026-12-09', shares: 50, nav: 1.2, fee: 0 })
    await request('POST', '/api/trades', { ...buy, type: 'sell', date: '2026-12-10', shares: 50, nav: 1.3, fee: 0 })
    assert.equal((await request('GET', path + '/history')).status, 'pending')
    await sync()
    const history = await request('GET', path + '/history')
    assert.equal(history.status, 'ready')
    assert.deepEqual(history.rows.map((row: ProfitHistoryRow) => row.dailyProfit), [-1, 10, 10, 15, -5])
    const range = await request('GET', path + '/history?startDate=2026-12-10&endDate=2026-12-10')
    assert.deepEqual(range.rows, [history.rows[3]])
    const { position } = await request('GET', path)
    assert.deepEqual([position.unitCost, position.dailyProfit, history.rows[4].totalProfit], [1.0733, -5, 29])
    await request('POST', '/api/trades', { ...buy, fundCode: '001557' })
    const assets = await request('GET', '/api/assets')
    assert.deepEqual([assets.dailyProfit, assets.profitDate, assets.updatedCount], [-5, '2026-12-11', 1])
})

test('补录分红、修改手续费和作废再投后，历史明细按有效流水重算', async () => {
    const { request, sync } = await ledger()
    const first = await request('POST', '/api/trades', buy)
    await sync()
    await request('POST', '/api/trades', { ...fund, date: '2026-12-08', type: 'cash_dividend', dividendAmount: 2 })
    const reinvest = await request('POST', '/api/trades', {
        ...fund, date: '2026-12-09', type: 'dividend_reinvestment', dividendAmount: 12, shares: 10
    })
    const { rows } = await request('GET', path + '/history')
    assert.deepEqual([rows[1].dailyProfit, rows[2].cost, rows[2].totalProfit], [12, 113, 33])
    assert.deepEqual(rows[2].tradeIds, [reinvest.id])
    await request('PATCH', '/api/trades/' + first.id, { version: 0, fee: 0 })
    await request('POST', '/api/trades/' + reinvest.id + '/void', { version: 0 })
    const latest = (await request('GET', path + '/history')).rows.at(-1)
    assert.deepEqual([latest.shares, latest.cost, latest.totalProfit], [100, 100, 27])
})

test('清仓再买保留已实现盈亏，缺少上一交易日净值时不展示跨日收益', async () => {
    const { request, sync } = await ledger('2026-12-10')
    await request('POST', '/api/trades', buy)
    await request('POST', '/api/trades', { ...buy, type: 'sell', date: '2026-12-08', nav: 1.1, fee: 0 })
    await request('POST', '/api/trades', { ...buy, date: '2026-12-09', nav: 1.2, fee: 0 })
    await sync()
    const { status, rows } = await request('GET', path + '/history')
    assert.equal(status, 'pending')
    assert.equal(rows[1].unitCost, null)
    assert.deepEqual([rows[2].totalProfit, rows[3].totalProfit, rows[3].dailyProfit], [9, 14, null])
    assert.equal((await request('GET', '/api/assets')).dailyProfit, null)
})
