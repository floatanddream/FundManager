import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { runMarketSyncCycle } from '../../src/plugins/market-sync'
import { build } from '../helper'

afterEach(() => { vi.unstubAllGlobals() })

test('采集器升级前目录接口返回 404，后端重启时补齐从未成功的目录和标签', async () => {
    const { catalogStore: store, log } = await build()
    const options = { store, log, signal: new AbortController().signal, collectorUrl: 'http://collector.test' }
    store.saveState({
        taskKey: 'etfs', lastSuccessAt: null, lastAttemptAt: '2026-12-12T15:35:00Z',
        nextRetryAt: null, retryCount: 1, lastError: 'HTTP 404'
    })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })))
    await runMarketSyncCycle({ ...options, now: new Date('2026-12-12T23:36:00+08:00') })
    const now = new Date('2026-12-12T23:59:00+08:00')
    assert.deepEqual(await runMarketSyncCycle({ ...options, now }), [])

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ dates: ['2026-12-11'] })))
    const results = await runMarketSyncCycle({ ...options, now, startup: true, runTask: async () => 1 })
    assert.deepEqual(results.slice(0, 2).map((result) => result.taskKey), ['funds', 'tags'])
    assert.equal(store.getState('funds').lastSuccessAt, now.toISOString())
    assert.equal(store.getState('tags').lastError, null)
    assert.equal(store.getState('etfs').lastError, null)
})

test('首次启动先补行情，单个标签失败后仅重试该标签', async () => {
    const { catalogStore: store, log } = await build()
    store.upsertTags([{ tagCode: 'BK000054', tagName: '半导体', category: 'industry' }])
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ dates: ['2026-12-11'] })))
    const start = Date.parse('2026-12-12T10:00:00+08:00')
    const cycle = (minutes: number) => runMarketSyncCycle({
        store,
        collectorUrl: 'http://collector.test',
        signal: new AbortController().signal,
        log,
        now: new Date(start + minutes * 60_000),
        runTask: async (key) => {
            if (!minutes && key === 'tag:BK000054') throw Object.assign(new Error('采集暂不可用'), { retryable: true })
            return 1
        }
    })

    const first = await cycle(0)
    assert.equal(first.length, 7)
    assert.ok(first.some(({ taskKey }) => taskKey === 'etfs'))
    assert.equal(first.at(-1)?.taskKey, 'tag:BK000054')
    assert.equal(store.getState('tag:BK000054').nextRetryAt, '2026-12-12T02:05:00.000Z')
    assert.deepEqual(await cycle(4), [])
    assert.deepEqual(await cycle(5), [{ taskKey: 'tag:BK000054', changes: 1 }])
    assert.equal(store.getState('tag:BK000054').retryCount, 0)
})
