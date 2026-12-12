import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'

const fundCode = '001577'
const headers = { authorization: 'Bearer intraday-history-test' }
const path = `/api/assets/${fundCode}/intraday`

afterEach(() => {
    vi.unstubAllEnvs()
    vi.useRealTimers()
})

test('指定日期保留历史估值，即使已有确认净值也返回并对比', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'intraday-history-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'intraday-history-test')
    vi.setSystemTime(new Date('2026-12-12T02:00:00.000Z'))
    const app = await build()
    const purchase = await app.inject({
        method: 'POST', url: '/api/trades', headers,
        payload: { fundCode, fundName: '嘉实低价策略股票', date: '2026-12-09', type: 'buy', shares: 100, nav: 1.1, fee: 1 }
    })
    assert.equal(purchase.json().code, 201, purchase.body)
    app.ledgerStore.saveNavHistory(fundCode, [{ navDate: '2026-12-09', nav: 1.1, source: 'confirmed' }])
    for (const [date, nav] of [['2026-12-09', 1.1], ['2026-12-10', 1.2], ['2026-12-11', 1.3]] as const) {
        app.ledgerStore.saveIntradayEstimate({
            fundCode,
            tradeDate: date,
            estimatedAt: `${date}T05:00:00.000Z`,
            nav,
            changePercent: 2
        })
    }
    app.ledgerStore.saveNavHistory(fundCode, [
        { navDate: '2026-12-10', nav: 1.21, source: 'confirmed' },
        { navDate: '2026-12-11', nav: 1.25, source: 'confirmed' }
    ])

    const sell = await app.inject({
        method: 'POST', url: '/api/trades', headers,
        payload: { fundCode, fundName: '嘉实低价策略股票', date: '2026-12-11', type: 'sell', shares: 50, nav: 1.25, fee: 0 }
    })
    assert.equal(sell.statusCode, 201, sell.body)
    const weekend = await app.inject({ url: path, headers })
    assert.equal(weekend.json().data.date, '2026-12-11')
    const response = await app.inject({ url: `${path}?date=2026-12-10`, headers })
    assert.equal(response.statusCode, 200, response.body)
    assert.equal(response.json().code, 200)
    assert.deepEqual(response.json().data, {
        fundCode,
        date: '2026-12-10',
        previousDate: '2026-12-09',
        nextDate: '2026-12-11',
        isTradingDay: true,
        confirmedNav: 1.21,
        points: [{
            estimatedAt: '2026-12-10T05:00:00.000Z',
            nav: 1.2,
            changePercent: 2,
            dailyProfit: 10
        }]
    })
})

test('开盘前默认回看上一估值日，显式无数据日期不替换且拒绝未来日期', async () => {
    vi.stubEnv('FUND_LEDGER_USER_ID', 'intraday-history-user')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'intraday-history-test')
    vi.setSystemTime(new Date('2026-12-11T01:00:00.000Z'))
    const app = await build()
    const purchase = await app.inject({
        method: 'POST', url: '/api/trades', headers,
        payload: { fundCode, fundName: '嘉实低价策略股票', date: '2026-12-09', type: 'buy', shares: 100, nav: 1.1, fee: 0 }
    })
    assert.equal(purchase.json().code, 201, purchase.body)
    app.ledgerStore.saveIntradayEstimate({
        fundCode, tradeDate: '2026-12-10', estimatedAt: '2026-12-10T05:00:00.000Z', nav: 1.2, changePercent: 2
    })
    app.ledgerStore.saveIntradayEstimate({
        fundCode, tradeDate: '2026-12-11', estimatedAt: '2026-12-11T05:00:00.000Z', nav: 1.3, changePercent: 3
    })

    const defaultResponse = await app.inject({ url: path, headers })
    assert.equal(defaultResponse.statusCode, 200, defaultResponse.body)
    assert.equal(defaultResponse.json().data.date, '2026-12-10')

    const emptyDate = await app.inject({ url: `${path}?date=2026-12-08`, headers })
    assert.equal(emptyDate.statusCode, 200, emptyDate.body)
    assert.equal(emptyDate.json().data.date, '2026-12-08')
    assert.deepEqual(emptyDate.json().data.points, [])

    const futureDate = await app.inject({ url: `${path}?date=2026-12-12`, headers })
    assert.equal(futureDate.statusCode, 400, futureDate.body)
    assert.equal(futureDate.json().code, 400)
})
