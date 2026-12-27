import { DatabaseSync } from 'node:sqlite'
import { expect, onTestFinished, test } from 'vitest'
import type { AlertFrequency } from '@fundmanager/contracts'
import { applyFrequency } from '../../src/alerts/frequency.js'
import type { Evaluation } from '../../src/alerts/types.js'
import { createAlertStateStore } from '../../src/ledger/alert-state-store.js'
import { createSqliteLedgerStore } from '../../src/ledger/sqlite-store.js'
import { applyMigrations } from '../../src/plugins/database.js'

const day = '2026-12-25'
const initial = new Date('2026-12-25T01:55:00.000Z')

function setup(frequency: AlertFrequency) {
    const database = new DatabaseSync(':memory:')
    onTestFinished(() => database.close())
    applyMigrations(database)
    const ledger = createSqliteLedgerStore(database)
    const rule = ledger.alerts.create('a', { fundCode: '001577', condition: 'navBelow', threshold: 1.6, frequency }, {
        now: initial, validSince: null
    })
    return { database, ledger, rule, states: createAlertStateStore(database) }
}

function evaluation(time: string, status: Evaluation['status']): Evaluation {
    return { status, actual: status === 'skipped' ? null : 1.6, threshold: 1.6, baseline: null, marketTime: time, reason: null }
}

test('仅一次触发关闭规则，重建状态存储仍可防重', () => {
    const { database, ledger, rule, states } = setup('once')
    const time = day + 'T02:00:00.000Z'
    expect(applyFrequency(states, 'a', rule, evaluation(time, 'matched'), day, time)).toBe(true)
    expect(ledger.alerts.list('a')[0].enabled).toBe(false)
    const restored = createAlertStateStore(database)
    expect(applyFrequency(restored, 'a', rule, evaluation(time, 'matched'), day, time)).toBe(false)
    expect(restored.get('b', rule.id)).toBeNull()
})

test('每日一次按行情日提醒，日内恢复再触线不重复', () => {
    const { rule, states } = setup('daily')
    const process = (time: string, status: Evaluation['status'], date = day) =>
        applyFrequency(states, 'a', rule, evaluation(time, status), date, time)
    expect(process(day + 'T02:00:00.000Z', 'matched')).toBe(true)
    expect(process(day + 'T02:05:00.000Z', 'unmatched')).toBe(false)
    expect(process(day + 'T02:10:00.000Z', 'matched')).toBe(false)
    expect(process('2026-12-28T02:00:00.000Z', 'matched', '2026-12-28')).toBe(true)
})

test('每次触发须恢复且超过冷却，缺数和倒序不算恢复，冷却结束不补发', () => {
    const { rule, states } = setup('eachCrossing')
    const process = (time: string, status: Evaluation['status']) => {
        const instant = day + 'T' + time + '.000Z'
        return applyFrequency(states, 'a', rule, evaluation(instant, status), day, instant)
    }
    expect(process('02:00:00', 'matched')).toBe(true)
    expect(process('02:05:00', 'skipped')).toBe(false)
    expect(process('02:04:00', 'matched')).toBe(false)
    expect(process('02:06:00', 'unmatched')).toBe(false)
    expect(process('02:10:00', 'matched')).toBe(false)
    expect(process('02:35:00', 'matched')).toBe(false)
    expect(process('02:40:00', 'unmatched')).toBe(false)
    expect(process('02:45:00', 'matched')).toBe(true)
    expect(process('02:30:00', 'unmatched')).toBe(false)
    expect(process('02:50:00', 'matched')).toBe(false)
})
