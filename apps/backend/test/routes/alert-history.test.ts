import type { AlertNotification } from '@fundmanager/contracts'
import { afterEach, expect, test, vi } from 'vitest'
import { build } from '../helper'

const headers = { authorization: 'Bearer history-test' }
const now = '2026-12-25T02:00:00.000Z'

afterEach(() => {
    vi.unstubAllEnvs()
})

test('预警消息按账本分页筛选并幂等标记已读，删除规则后保留历史', async () => {
    vi.stubEnv('FUND_LEDGER_TOKEN', 'history-test')
    vi.stubEnv('FUND_LEDGER_USER_ID', 'first')
    const app = await build()
    const store = app.ledgerStore
    if (!store) throw new Error('测试账本未配置')
    const context = { now: new Date(now), validSince: null }
    const first = store.alerts.create('first', { fundCode: '001577', condition: 'navBelow', threshold: 1.6 }, context)
    const second = store.alerts.create('second', { fundCode: '011609', condition: 'navBelow', threshold: 1 }, context)
    const message: AlertNotification = {
        id: 'message-a', ruleId: first.id, fundCode: '001577', fundName: '基金甲', condition: 'navBelow',
        frequency: 'once', threshold: 1.6, actualValue: 1.59, baselineValue: null, source: 'estimate',
        marketTime: now, triggeredAt: now, readAt: null,
        snapshot: { nav: 1.59, baselineAt: null, shares: null, cost: null, value: null }
    }
    store.notifications.insert('first', message)
    store.notifications.insert('second', { ...message, id: 'message-b', ruleId: second.id, fundCode: '011609' })
    store.notifications.insert('first', { ...message, id: 'message-c', ruleId: 'another-rule', fundCode: '000001' })
    store.alerts.remove('first', first.id)

    const history = (url = '/api/alerts/history') => app.inject({ url, headers })
    const read = (id: string) => app.inject({ method: 'PATCH', url: '/api/alerts/history/' + id + '/read', headers })
    expect((await history('/api/alerts/history?page=1&pageSize=1')).json().data).toMatchObject({ total: 2, page: 1, pageSize: 1 })
    expect((await history('/api/alerts/history?fundCode=001577&unreadOnly=true')).json().data.items).toEqual([message])
    expect((await app.inject({ url: '/api/alerts/unread-count', headers })).json().data.unreadCount).toBe(2)
    expect((await read('message-b')).statusCode).toBe(404)
    expect((await read('message-a')).json().data.unreadCount).toBe(1)
    const readAt = (await history('/api/alerts/history?fundCode=001577')).json().data.items[0].readAt
    expect((await read('message-a')).json().data.unreadCount).toBe(1)
    expect((await history('/api/alerts/history?fundCode=001577')).json().data.items[0].readAt).toBe(readAt)
    expect((await app.inject({ method: 'PATCH', url: '/api/alerts/history/read-all', headers })).json().data.unreadCount).toBe(0)
    vi.stubEnv('FUND_LEDGER_USER_ID', 'second')
    expect((await history()).json().data.items.map((item: AlertNotification) => item.id)).toEqual(['message-b'])
    expect((await app.inject({ url: '/api/alerts/unread-count', headers })).json().data.unreadCount).toBe(1)
    expect((await app.inject({ url: '/api/alerts/history' })).statusCode).toBe(401)
})
