import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { createSqliteLedgerStore } from '../../src/ledger/sqlite-store.js'
import { applyMigrations } from '../../src/plugins/database.js'
import { getBeijingDateTime, getBeijingDate, isTradingDay } from '../../src/funds/trading-calendar.js'
import { syncConfirmedNavs } from '../../src/funds/confirmed-nav-sync.js'
import { isConfirmedNavSyncTime, isIntradaySyncTime } from '../../src/plugins/confirmed-nav-sync.js'

afterEach(() => {
    vi.unstubAllGlobals()
})

test('北京时间 helper 在 UTC 跨日时返回准确的交易时段日期与时间', () => {
    const time = new Date('2026-12-11T16:30:00.000Z')
    assert.deepEqual(getBeijingDateTime(time), { date: '2026-12-12', hour: 0, minute: 30 })
    assert.equal(getBeijingDate(time), '2026-12-12')
})

test('自动同步时刻覆盖确认净值及盘中采集窗口端点', () => {
    assert.equal(isConfirmedNavSyncTime(20, 30), true)
    assert.equal(isConfirmedNavSyncTime(23, 30), true)
    assert.equal(isIntradaySyncTime(9, 30), true)
    assert.equal(isIntradaySyncTime(11, 30), true)
    assert.equal(isIntradaySyncTime(13, 0), true)
    assert.equal(isIntradaySyncTime(15, 0), true)
    assert.equal(isIntradaySyncTime(11, 35), false)
    assert.equal(isIntradaySyncTime(15, 5), false)
})

test('交易日历不可用时返回 null，避免将周末误判为交易日', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('unavailable', { status: 503 })))
    assert.equal(await isTradingDay('http://collector.test', '2026-12-12'), null)
})

test('已覆盖年份的周末没有交易日', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ dates: [] })))
    assert.equal(await isTradingDay('http://collector.test', '2026-12-12'), false)
})

test('跨账本同步持仓和日涨跌规则，跳过清仓及已达目标的基金', async ({ onTestFinished }) => {
    const db = new DatabaseSync(':memory:')
    onTestFinished(() => db.close())
    applyMigrations(db)
    const store = createSqliteLedgerStore(db)
    const buy = { fundName: '基金', type: 'buy', date: '2026-12-10', shares: 10, nav: 1, fee: 0 } as const
    store.createTrade('a', { ...buy, fundCode: '000001' })
    store.createTrade('b', { ...buy, fundCode: '000002' })
    store.createTrade('b', { ...buy, fundCode: '000003' })
    store.createTrade('b', { ...buy, fundCode: '000003', type: 'sell', date: '2026-12-11' })
    for (const fundCode of ['000001', '000004']) {
        store.alerts.create('b', { fundCode, condition: 'dailyRise', threshold: 3 }, { now: new Date(), validSince: null })
    }
    store.saveConfirmedNav('000002', { nav: 1.1, navDate: '2026-12-12', source: 'confirmed' })
    store.saveConfirmedNav('000004', { nav: 1.1, navDate: '2026-12-10', source: 'confirmed' })
    const saveConfirmedNav = vi.spyOn(store, 'saveConfirmedNav')
    const savedCodes: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
        const url = String(input)
        const code = url.match(/funds\/(\d{6})\/confirmed-nav/)?.[1]
        if (!code) throw new Error(`Unexpected URL: ${url}`)
        savedCodes.push(code)
        const navDate = code === '000004' ? '2026-12-10' : '2026-12-11'
        return Response.json({ quote: { fundCode: code, navDate, nav: 1.2 } })
    }))
    const log = { warn: vi.fn(), error: vi.fn(), info: vi.fn() } as never

    const result = await syncConfirmedNavs({
        store,
        collectorUrl: 'http://collector.test',
        targetDate: '2026-12-11',
        signal: new AbortController().signal,
        log,
        delay: async () => {}
    })

    assert.deepEqual(savedCodes, ['000001', '000004'])
    assert.equal(saveConfirmedNav.mock.calls.length, 1)
    assert.deepEqual(result, { updated: 1, unchanged: 0, skipped: 1, noData: 1, failed: 0 })
})

test('网络失败后按一、三分钟间隔各重试一次', async ({ onTestFinished }) => {
    const db = new DatabaseSync(':memory:')
    onTestFinished(() => db.close())
    applyMigrations(db)
    const store = createSqliteLedgerStore(db)
    store.createTrade('a', { fundCode: '123456', fundName: '基金', type: 'buy', date: '2026-12-10', shares: 10, nav: 1, fee: 0 })
    const fetchMock = vi.fn()
        .mockRejectedValueOnce(new TypeError('fetch failed'))
        .mockRejectedValueOnce(new TypeError('fetch failed'))
        .mockResolvedValueOnce(Response.json({ quote: { fundCode: '123456', navDate: '2026-12-12', nav: 1.2 } }))
    vi.stubGlobal('fetch', fetchMock)
    const delays: number[] = []

    const result = await syncConfirmedNavs({
        store,
        collectorUrl: 'http://collector.test',
        targetDate: '2026-12-12',
        signal: new AbortController().signal,
        log: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } as never,
        delay: async (milliseconds: number) => { delays.push(milliseconds) }
    })

    assert.equal(fetchMock.mock.calls.length, 3)
    assert.deepEqual(delays, [60_000, 180_000])
    assert.equal(result.updated, 1)
})
