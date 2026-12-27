import { EventEmitter } from 'node:events'
import type { ServerResponse } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { expect, test, vi } from 'vitest'
import { addAlertConnection, closeAlertConnections, closeAlertSession, publishAlert } from '../../src/alerts/connections.js'
import { createSqliteLedgerStore } from '../../src/ledger/sqlite-store.js'
import { applyMigrations } from '../../src/plugins/database.js'

class TestConnection extends EventEmitter {
    chunks: string[] = []

    destroyed = false

    writableEnded = false

    writableLength = 0

    write(text: string): boolean {
        this.chunks.push(text)
        return true
    }

    destroy(): void {
        this.destroyed = true
        this.emit('close')
    }

    end(): void {
        this.writableEnded = true
        this.emit('close')
    }

    asResponse(): ServerResponse {
        return this as unknown as ServerResponse
    }
}

test('事件按账本用户广播，断开和慢连接释放资源', ({ onTestFinished }) => {
    const db = new DatabaseSync(':memory:')
    applyMigrations(db)
    const store = createSqliteLedgerStore(db)
    const first = new TestConnection()
    const second = new TestConnection()
    const other = new TestConnection()
    vi.useFakeTimers()
    onTestFinished(() => {
        closeAlertConnections(store)
        vi.useRealTimers()
        db.close()
    })
    addAlertConnection(store, 'a', first.asResponse())
    addAlertConnection(store, 'a', second.asResponse())
    addAlertConnection(store, 'b', other.asResponse())
    expect(first.chunks[0]).toBe('event: ready\ndata: {"unreadCount":0}\n\n')
    second.writableLength = 65_537
    publishAlert(store, 'a', { type: 'read', data: { id: null, unreadCount: 0 } })
    expect(first.chunks[1]).toBe('event: read\ndata: {"id":null,"unreadCount":0}\n\n')
    expect(second.destroyed).toBe(true)
    expect(other.chunks).toHaveLength(1)
    vi.advanceTimersByTime(20_000)
    expect(first.chunks[2]).toBe(': heartbeat\n\n')
    closeAlertConnections(store)
    expect(first.writableEnded).toBe(true)
    expect(other.writableEnded).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
})

test('撤销会话只关闭对应标签页，失效会话无法继续接收消息', ({ onTestFinished }) => {
    const db = new DatabaseSync(':memory:')
    applyMigrations(db)
    const store = createSqliteLedgerStore(db)
    const first = new TestConnection()
    const tab = new TestConnection()
    const second = new TestConnection()
    const other = new TestConnection()
    let active = true
    onTestFinished(() => {
        closeAlertConnections(store)
        db.close()
    })
    addAlertConnection(store, 'a', first.asResponse(), { id: 'first', isActive: () => true })
    addAlertConnection(store, 'a', tab.asResponse(), { id: 'first', isActive: () => true })
    addAlertConnection(store, 'a', second.asResponse(), { id: 'second', isActive: () => active })
    addAlertConnection(store, 'b', other.asResponse(), { id: 'other', isActive: () => true })
    closeAlertSession(store, 'a', 'first')
    expect(first.writableEnded).toBe(true)
    expect(tab.writableEnded).toBe(true)
    expect(second.writableEnded).toBe(false)
    expect(other.writableEnded).toBe(false)
    active = false
    publishAlert(store, 'a', { type: 'read', data: { id: null, unreadCount: 0 } })
    expect(second.writableEnded).toBe(true)
    expect(second.chunks).toHaveLength(1)
    expect(other.chunks).toHaveLength(1)
})
