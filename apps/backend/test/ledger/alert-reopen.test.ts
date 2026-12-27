import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import { acceptEstimate } from '../../src/alerts/process-market.js'
import { createSqliteLedgerStore } from '../../src/ledger/sqlite-store.js'
import { applyMigrations } from '../../src/plugins/database.js'

test('重新打开独立内存账本连接后保留冷却、消息及账本隔离', () => {
    const uri = 'file:alert-reopen-566?mode=memory&cache=shared'
    // 保持共享内存库存活，业务连接关闭后重新打开。
    const keeper = new DatabaseSync(uri)
    let connection = new DatabaseSync(uri)
    try {
        applyMigrations(connection)
        let ledger = createSqliteLedgerStore(connection)
        const fundCode = '001577'
        const tradeDate = '2026-12-25'
        const context = { now: new Date(tradeDate + 'T01:55:00Z'), validSince: null }
        const first = ledger.alerts.create('a', { fundCode, condition: 'navBelow', threshold: 1.6, frequency: 'eachCrossing' }, context)
        ledger.alerts.create('b', { fundCode, condition: 'navBelow', threshold: 1.5 }, context)
        const quote = (time: string, nav: number) => {
            const estimatedAt = tradeDate + 'T' + time + '.000Z'
            return acceptEstimate(ledger, { fundCode, tradeDate, estimatedAt, nav, changePercent: -3 }, new Date(estimatedAt))
        }
        quote('02:00:00', 1.59)
        expect(ledger.notifications.unreadCount('a')).toBe(1)
        expect(ledger.notifications.unreadCount('b')).toBe(0)
        connection.close()
        connection = new DatabaseSync(uri)
        ledger = createSqliteLedgerStore(connection)
        expect(quote('02:00:00', 1.59).status).toBe('unchanged')
        quote('02:05:00', 1.65)
        quote('02:10:00', 1.59)
        expect(ledger.notifications.unreadCount('a')).toBe(1)
        quote('02:35:00', 1.65)
        quote('02:40:00', 1.59)
        expect(ledger.notifications.unreadCount('a')).toBe(2)
        expect(ledger.alertStates.get('b', first.id)).toBeNull()
        const message = ledger.notifications.list('a', {}).items[0]
        expect(ledger.notifications.markRead('b', message.id, new Date().toISOString())).toBe('missing')
        expect(ledger.notifications.unreadCount('a')).toBe(2)
        expect(ledger.notifications.markRead('a', message.id, new Date().toISOString())).toBe('updated')
        expect(ledger.notifications.unreadCount('a')).toBe(1)
        expect(ledger.notifications.unreadCount('b')).toBe(0)
    } finally {
        connection.close()
        keeper.close()
    }
})
