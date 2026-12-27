import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import { AlertBaselineUnavailableError } from '../../src/ledger/alert-rule-store.js'
import { createSqliteLedgerStore } from '../../src/ledger/sqlite-store.js'
import { applyMigrations } from '../../src/plugins/database.js'

const fundCode = '011609'
const morning = { now: new Date('2026-12-24T02:00:30Z'), validSince: new Date('2026-12-24T01:56:00Z') }
const nextDay = { now: new Date('2026-12-25T02:00:30Z'), validSince: new Date('2026-12-25T01:56:00Z') }

test('空仓用户可设置两档预警，另一账本不能读取、修改或删除', ({ onTestFinished }) => {
    const db = new DatabaseSync(':memory:')
    onTestFinished(() => db.close())
    applyMigrations(db)
    const { alerts } = createSqliteLedgerStore(db)
    const first = alerts.create('a', { fundCode, condition: 'navBelow', threshold: 1.6 }, morning)
    const second = alerts.create('a', { fundCode, condition: 'navBelow', threshold: 1.55 }, morning)
    expect(first).toMatchObject({ enabled: true, frequency: 'once', baseline: null })
    expect(alerts.list('b')).toEqual([])
    expect(alerts.update('b', first.id, { enabled: false }, nextDay)).toBeNull()
    expect(alerts.remove('b', first.id)).toBe(false)
    expect(alerts.update('a', first.id, { threshold: 1.6 }, nextDay)).toEqual(first)
    expect(alerts.remove('a', first.id)).toBe(true)
    expect(alerts.list('a', fundCode)).toEqual([second])
})

test('相对预警跨日编辑和启停保留基准，缺报价时不能创建或重设', ({ onTestFinished }) => {
    const db = new DatabaseSync(':memory:')
    onTestFinished(() => db.close())
    applyMigrations(db)
    const store = createSqliteLedgerStore(db)
    const input = { fundCode, condition: 'relativeDrop', threshold: 3 } as const
    expect(() => store.alerts.create('a', input, morning)).toThrow(AlertBaselineUnavailableError)
    const quote = { fundCode, tradeDate: '2026-12-24', estimatedAt: '2026-12-24T02:00:00.000Z', nav: 1.653, changePercent: 1 }
    store.saveIntradayEstimate(quote)
    const rule = store.alerts.create('a', input, morning)
    expect(rule.baseline).toEqual({ nav: 1.653, estimatedAt: quote.estimatedAt })
    store.alerts.update('a', rule.id, { enabled: false }, morning)
    applyMigrations(db)
    const { alerts } = createSqliteLedgerStore(db)
    const edited = alerts.update('a', rule.id, { enabled: true, threshold: 4 }, nextDay)
    expect(edited).toMatchObject({ baseline: rule.baseline, effectiveAfter: nextDay.now.toISOString() })
    expect(() => alerts.update('a', rule.id, { resetBaseline: true }, nextDay)).toThrow(AlertBaselineUnavailableError)
    expect(alerts.list('a')).toEqual([edited])
    store.saveIntradayEstimate({ ...quote, tradeDate: '2026-12-25', estimatedAt: '2026-12-25T02:00:00.000Z', nav: 1.6 })
    expect(alerts.update('a', rule.id, { resetBaseline: true }, nextDay)?.baseline?.nav).toBe(1.6)
})
