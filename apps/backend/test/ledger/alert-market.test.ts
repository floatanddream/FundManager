import { DatabaseSync } from 'node:sqlite'
import { expect, onTestFinished, test, vi } from 'vitest'
import * as connections from '../../src/alerts/connections.js'
import { acceptConfirmedNav, acceptEstimate } from '../../src/alerts/process-market.js'
import { createSqliteLedgerStore } from '../../src/ledger/sqlite-store.js'
import { applyMigrations } from '../../src/plugins/database.js'

const fundCode = '001577'
const tradeDate = '2026-12-25'
const yesterday = '2026-12-24'
const context = { now: new Date(tradeDate + 'T01:55:00Z'), validSince: null }
const now = new Date(tradeDate + 'T02:00:15Z')
const estimate = { fundCode, tradeDate, estimatedAt: tradeDate + 'T02:00:00.000Z', nav: 1.6, changePercent: -3.21 }

function setup() {
    const db = new DatabaseSync(':memory:')
    onTestFinished(() => db.close())
    applyMigrations(db)
    return createSqliteLedgerStore(db)
}

test('持仓和盘中规则分别决定监测范围，清仓及关闭规则后退出', () => {
    const store = setup()
    store.createTrade('a', { fundCode, fundName: '基金', type: 'buy', date: yesterday, shares: 100, nav: 1, fee: 0 })
    const rule = store.alerts.create('b', { fundCode, condition: 'navBelow', threshold: 1.6 }, context)
    expect(store.getMonitoringFunds()).toEqual({ held: [fundCode], intraday: [fundCode], daily: [] })
    store.createTrade('a', { fundCode, fundName: '基金', type: 'sell', date: tradeDate, shares: 100, nav: 1, fee: 0 })
    expect(store.getMonitoringFunds()).toEqual({ held: [], intraday: [fundCode], daily: [] })
    store.alerts.update('b', rule.id, { enabled: false }, context)
    expect(store.getMonitoringFunds()).toEqual({ held: [], intraday: [], daily: [] })
})

test('同一报价按账本判断，修改阈值前的报价不重放，关闭最后一条规则后退出监测', () => {
    const store = setup()
    const first = store.alerts.create('a', { fundCode, condition: 'navBelow', threshold: 1.6 }, context)
    const second = store.alerts.create('b', { fundCode, condition: 'dailyDrop', threshold: 3 }, context)
    expect(store.getMonitoringFunds()).toEqual({ held: [], intraday: [fundCode], daily: [fundCode] })
    store.saveNavHistory(fundCode, [{ navDate: yesterday, nav: 1.653, source: 'confirmed' }])
    store.alerts.update('a', first.id, { threshold: 1.61 }, { ...context, now })
    expect(acceptEstimate(store, estimate, now, yesterday).decisions).toMatchObject([
        { userId: 'b', evaluation: { status: 'matched', baseline: 1.653 } }
    ])
    expect(acceptEstimate(store, estimate, now, yesterday)).toEqual({ status: 'unchanged', decisions: [] })
    const older = { ...estimate, estimatedAt: tradeDate + 'T01:59:00.000Z' }
    expect(acceptEstimate(store, older, now, yesterday).status).toBe('stale')
    store.alerts.remove('a', first.id)
    store.alerts.update('b', second.id, { enabled: false }, { ...context, now })
    expect(store.getMonitoringFunds().intraday).toEqual([])
})

test('上一交易日缺数时不借用更早净值，绝对值规则仍判断，次日重新选择基准', () => {
    const store = setup()
    store.alerts.create('a', { fundCode, condition: 'dailyDrop', threshold: 3 }, context)
    store.alerts.create('a', { fundCode, condition: 'navBelow', threshold: 1.6 }, context)
    store.saveNavHistory(fundCode, [{ navDate: '2026-12-23', nav: 1.7, source: 'confirmed' }])
    const { decisions } = acceptEstimate(store, estimate, now, yesterday)
    expect(decisions.map(({ evaluation }) => evaluation.status).sort()).toEqual(['matched', 'skipped'])
    store.saveConfirmedNav(fundCode, { navDate: tradeDate, nav: 1.65, source: 'confirmed' })
    const monday = { ...estimate, tradeDate: '2026-12-28', estimatedAt: '2026-12-28T02:00:00.000Z' }
    const next = acceptEstimate(store, monday, new Date(monday.estimatedAt), tradeDate)
    expect(next.decisions.find(({ evaluation }) => evaluation.threshold === 3)?.evaluation.baseline).toBe(1.65)
})

test('两账本持仓成本分别计算，只在新净值日判断，重复同步和净值更正不重发', () => {
    const store = setup()
    for (const userId of ['a', 'b']) {
        store.createTrade(userId, {
            fundCode, fundName: '基金', type: 'buy', date: yesterday, shares: 100, nav: userId === 'a' ? 1 : 0.9, fee: 0
        })
        store.alerts.create(userId, { fundCode, condition: 'holdingLoss', threshold: 10 }, context)
    }
    store.saveConfirmedNav(fundCode, { navDate: yesterday, nav: 0.94, source: 'confirmed' })
    acceptEstimate(store, { ...estimate, nav: 0.9 }, now, yesterday)
    expect(store.notifications.unreadCount('a')).toBe(0)
    const quote = { navDate: tradeDate, nav: 0.9, source: 'confirmed' as const }
    const evening = new Date(tradeDate + 'T13:00:00Z')
    const { decisions } = acceptConfirmedNav(store, fundCode, quote, evening)
    expect(decisions.find((row) => row.userId === 'a')?.evaluation.status).toBe('matched')
    expect(decisions.find((row) => row.userId === 'b')?.evaluation.status).toBe('unmatched')
    expect(store.notifications.list('a', {}).items[0]).toMatchObject({
        source: 'confirmed', marketTime: tradeDate, triggeredAt: evening.toISOString(), actualValue: -10,
        snapshot: { nav: 0.9, shares: 100, cost: 100, value: 90 }
    })
    expect(store.notifications.unreadCount('b')).toBe(0)
    expect(acceptConfirmedNav(store, fundCode, quote, evening)).toEqual({ updated: false, decisions: [] })
    expect(acceptConfirmedNav(store, fundCode, { ...quote, nav: 0.89 }, evening)).toEqual({ updated: true, decisions: [] })
    expect(store.notifications.list('a', {}).items[0].snapshot.nav).toBe(0.9)
})

test('消息写入失败回滚行情与规则，再次同步可同时触发两个档位', () => {
    const publish = vi.spyOn(connections, 'publishAlert')
    onTestFinished(() => { publish.mockRestore() })
    const store = setup()
    const first = store.alerts.create('a', { fundCode, condition: 'navBelow', threshold: 1.61 }, context)
    store.alerts.create('a', { fundCode, condition: 'navBelow', threshold: 1.6 }, context)
    const insert = store.notifications.insert
    vi.spyOn(store.notifications, 'insert').mockImplementationOnce(insert).mockImplementationOnce(() => { throw new Error('写入失败') })
    expect(() => acceptEstimate(store, estimate, now)).toThrow('写入失败')
    expect(publish).not.toHaveBeenCalled()
    expect(store.getLastEstimate(fundCode)).toBeNull()
    expect(store.alertStates.get('a', first.id)).toBeNull()
    expect(store.alerts.list('a').every((rule) => rule.enabled)).toBe(true)
    acceptEstimate(store, estimate, now)
    expect(store.notifications.unreadCount('a')).toBe(2)
    expect(publish).toHaveBeenCalledTimes(2)
    expect(store.alerts.list('a').every((rule) => !rule.enabled)).toBe(true)
    store.alerts.remove('a', first.id)
    expect(store.alertStates.get('a', first.id)).toBeNull()
    expect(store.notifications.list('a', {}).items.map((item) => item.threshold).sort()).toEqual([1.6, 1.61])
})

test('重新加载账本和切换频率保留触线状态，恢复后仍能触发一次', () => {
    const db = new DatabaseSync(':memory:')
    onTestFinished(() => db.close())
    applyMigrations(db)
    const original = createSqliteLedgerStore(db)
    const rule = original.alerts.create('a', { fundCode, condition: 'navBelow', frequency: 'eachCrossing', threshold: 1.6 }, context)
    acceptEstimate(original, estimate, now)
    applyMigrations(db)
    const store = createSqliteLedgerStore(db)
    function quoteAt(minute: string, nav: number) {
        const estimatedAt = tradeDate + 'T02:' + minute + ':00.000Z'
        acceptEstimate(store, { ...estimate, nav, estimatedAt }, new Date(estimatedAt))
    }
    quoteAt('31', 1.59)
    const later = { ...context, now: new Date(tradeDate + 'T02:31:10Z') }
    store.alerts.update('a', rule.id, { frequency: 'once' }, later)
    quoteAt('32', 1.59)
    expect(store.notifications.unreadCount('a')).toBe(1)
    quoteAt('33', 1.65)
    quoteAt('34', 1.59)
    expect(store.notifications.unreadCount('a')).toBe(2)
    expect(store.alerts.list('a')[0].enabled).toBe(false)
})

test.each(['重新开启', '修改阈值'])('%s后重置触线状态，等待下一笔有效报价', (action) => {
    const store = setup()
    const rule = store.alerts.create('a', { fundCode, condition: 'navBelow', threshold: 1.6, frequency: 'eachCrossing' }, context)
    acceptEstimate(store, estimate, now)
    if (action === '重新开启') store.alerts.update('a', rule.id, { enabled: false }, { ...context, now })
    const patch = action === '重新开启' ? { enabled: true } : { threshold: 1.61 }
    store.alerts.update('a', rule.id, patch, { ...context, now })
    expect(store.alertStates.get('a', rule.id)).toBeNull()
    expect(store.notifications.unreadCount('a')).toBe(1)
    const next = new Date(tradeDate + 'T02:01:00Z')
    acceptEstimate(store, { ...estimate, estimatedAt: next.toISOString() }, next)
    expect(store.notifications.unreadCount('a')).toBe(2)
})
