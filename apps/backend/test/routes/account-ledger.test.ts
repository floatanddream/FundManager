import { randomUUID } from 'node:crypto'
import { afterEach, expect, test, vi } from 'vitest'
import { acceptEstimate } from '../../src/alerts/process-market.js'
import { build } from '../helper'

const origin = 'https://fund.example'
const credentials = { username: 'owner', password: 'sample owner password' }
const fund = { fundCode: '001577', fundName: '嘉实低价策略股票' }
const trade = { ...fund, type: 'buy', date: '2026-12-07', nav: 1, shares: 100, fee: 0 }
const legacy = { authorization: 'Bearer legacy-token' }

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

async function accountApp(memory?: string) {
    vi.stubEnv('FUND_AUTH_MODE', 'account')
    vi.stubEnv('FUND_WEB_ORIGIN', origin)
    vi.stubEnv('FUND_AUTH_ALLOW_REGISTRATION', 'true')
    vi.stubGlobal('fetch', async () => new Response('var r = [];'))
    const app = await build(memory)

    async function login(action: 'login' | 'register', username = credentials.username) {
        const response = await app.inject({
            method: 'POST', url: '/api/auth/' + action, headers: { origin }, payload: { ...credentials, username }
        })
        expect(response.statusCode).toBe(action === 'register' ? 201 : 200)
        return { cookie: response.headers['set-cookie'].toString().split(';')[0], origin }
    }

    return { app, login }
}

test('两个账号使用相同申购请求编号时独立记账，不能修正对方交易或取消对方申请', async () => {
    vi.stubEnv('FUND_LEDGER_TOKEN', 'legacy-token')
    vi.stubEnv('FUND_LEDGER_USER_ID', 'old')
    const { app, login } = await accountApp()
    const a = await login('register')
    const b = await login('register', 'second')
    const url = '/api/trades'
    const method = 'POST'
    expect((await app.inject({ url, headers: legacy })).statusCode).toBe(401)
    for (const headers of [{ cookie: a.cookie }, { ...a, origin: 'https://other.example' }]) {
        expect((await app.inject({ url, method, headers, payload: trade })).statusCode).toBe(403)
    }
    const buy = async (user: typeof a, shares: number) => {
        const headers = { ...user, 'idempotency-key': 'buy-1' }
        const result = await app.inject({ method, url, headers, payload: { ...trade, shares } })
        expect(result.statusCode).toBe(201)
        return result.json().data.id
    }
    const id = await buy(a, 100)
    expect((await app.inject({ url, headers: b })).json().data).toEqual([])
    await buy(b, 50)
    const position = await app.inject({ url: '/api/assets/001577', headers: b })
    expect(position.headers['cache-control']).toBe('no-store')
    expect(position.json().data.position).toMatchObject({ shares: 50, cost: 50 })
    const edit = await app.inject({ method: 'PATCH', url: url + '/' + id, headers: b, payload: { version: 0, fee: 2 } })
    expect(edit.statusCode).toBe(404)
    const order = await app.inject({
        method, url: '/api/trade-orders', headers: a, payload: { ...fund, type: 'buy', date: trade.date, amount: 100 }
    })
    expect(order.statusCode).toBe(201)
    const cancel = '/api/trade-orders/' + order.json().data.id + '/cancel'
    expect((await app.inject({ method, url: cancel, headers: b })).statusCode).toBe(404)
    await app.inject({ method, url: '/api/auth/logout', headers: a })
    expect((await app.inject({ url, headers: { ...a, ...legacy } })).statusCode).toBe(401)
    expect((await app.inject({ url: '/api/alerts/stream', headers: a })).statusCode).toBe(401)
    expect((await app.inject({ url, headers: b })).statusCode).toBe(200)
})

test('原账本绑定账号后保留交易、修正、申请、持仓和预警，仅本人能操作消息与规则', async () => {
    const memory = randomUUID()
    const user = 'legacy-owner'
    vi.stubEnv('FUND_AUTH_MODE', 'legacy')
    vi.stubEnv('FUND_LEDGER_TOKEN', 'legacy-token')
    vi.stubEnv('FUND_LEDGER_USER_ID', user)
    vi.stubGlobal('fetch', async () => new Response('var r = [];'))
    const old = await build(memory)
    const store = old.ledgerStore
    const input = { ...trade, type: 'buy' as const }
    const { trade: saved } = store.createTrade(user, input)
    store.reviseTrade(user, saved.id, 0, { ...input, fee: 1 })
    store.createTradeOrder(user, { ...fund, type: 'buy', date: trade.date, amount: 200 })
    const tradeDate = '2026-12-25'
    const estimatedAt = tradeDate + 'T02:00:00.000Z'
    const rule = store.alerts.create(user, {
        fundCode: fund.fundCode, condition: 'navBelow', threshold: 1.6, frequency: 'eachCrossing'
    }, { now: new Date(tradeDate + 'T01:55:00Z'), validSince: null })
    acceptEstimate(store, { fundCode: fund.fundCode, tradeDate, estimatedAt, nav: 1.59, changePercent: -3 }, new Date(estimatedAt))
    const state = store.alertStates.get(user, rule.id)
    expect(state?.lastTriggeredAt).toBe(estimatedAt)
    const paths = [
        '/api/trades', '/api/trades/' + saved.id + '/revisions', '/api/trade-orders', '/api/assets/001577',
        '/api/alerts/rules', '/api/alerts/history', '/api/alerts/unread-count'
    ]
    async function snapshot(server: typeof old, headers: Record<string, string>) {
        return Promise.all(paths.map(async url => {
            const response = await server.inject({ url, headers })
            expect(response.statusCode, url).toBe(200)
            return response.json().data
        }))
    }
    const invalid = await old.authStore.bindLedger(user, { ...credentials, username: 'a' })
    expect(invalid.error).toBe('INVALID_REQUEST')
    const before = await snapshot(old, legacy)
    expect(before[3].position).toMatchObject({ shares: 100, cost: 101, holdingProfit: -1 })
    expect(before[6].unreadCount).toBe(1)
    expect(await old.authStore.bindLedger(user, credentials)).toMatchObject({ id: user })
    expect((await old.inject({ url: '/api/trades', headers: legacy })).statusCode).toBe(403)
    const { app, login } = await accountApp(memory)
    const owner = await login('login')
    expect(await snapshot(app, owner)).toEqual(before)
    expect(app.ledgerStore.alertStates.get(user, rule.id)).toEqual(state)
    const headers = await login('register', 'other')
    const url = '/api/alerts/history/' + before[5].items[0].id + '/read'
    expect((await app.inject({ method: 'PATCH', url, headers })).statusCode).toBe(404)
    expect((await app.inject({ method: 'DELETE', url: '/api/alerts/rules/' + rule.id, headers })).statusCode).toBe(404)
    expect((await app.inject({ method: 'PATCH', url, headers: owner })).json().data.unreadCount).toBe(0)
})
