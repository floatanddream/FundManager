import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { runMarketSyncCycle } from '../../src/plugins/market-sync'
import { build } from '../helper'

afterEach(() => { vi.unstubAllGlobals() })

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
    assert.equal(first.length, 6)
    assert.equal(first.at(-1)?.taskKey, 'tag:BK000054')
    assert.equal(store.getState('tag:BK000054').nextRetryAt, '2026-12-12T02:05:00.000Z')
    assert.deepEqual(await cycle(4), [])
    assert.deepEqual(await cycle(5), [{ taskKey: 'tag:BK000054', changes: 1 }])
    assert.equal(store.getState('tag:BK000054').retryCount, 0)
})
