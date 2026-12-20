import type { FastifyBaseLogger } from 'fastify'
import type { CatalogStore } from './catalog-types.js'
import type { createHistoryStore } from './history-store.js'
import { fetchDailyBars, fetchPublicEvents, HistoryRateLimitError, type BarSource } from './history-collector.js'
import { getBeijingDateTime } from './trading-calendar.js'
import { fetchIndexHistory } from './indices.js'

const retryMinutes = [5, 15, 30, 60]
const hourMs = 3_600_000

/** 首次按需补齐历史，同一基金同一来源的并发请求共用一次采集。关闭时等待未完成任务退出。 */
export function createHistoryService(store: ReturnType<typeof createHistoryStore>, catalog: CatalogStore, log: FastifyBaseLogger) {
    const pending = new Map<string, Promise<void>>()
    const controller = new AbortController()
    const { signal } = controller
    const limitKey = 'klines:limit:eastmoney'

    async function refresh(taskKey: string, lifetime: number, update: (base: string) => Promise<void>) {
        const base = process.env.FUND_NAV_COLLECTOR_URL?.trim()
        if (!base || signal.aborted) return
        const running = pending.get(taskKey)
        if (running) return running
        const previous = catalog.getState(taskKey)
        if (previous?.nextRetryAt && Date.parse(previous.nextRetryAt) > Date.now()) return
        if (previous?.lastSuccessAt && Date.now() - Date.parse(previous.lastSuccessAt) < lifetime) return

        const lastAttemptAt = new Date().toISOString()
        const task = update(base).then(() => {
            const lastSuccessAt = new Date().toISOString()
            catalog.saveState({ taskKey, lastAttemptAt, lastSuccessAt, retryCount: 0, lastError: null, nextRetryAt: null })
        }).catch((error: unknown) => {
            if (signal.aborted) return
            const retryCount = (previous?.retryCount ?? 0) + 1
            const minutes = retryMinutes[Math.min(retryCount, retryMinutes.length) - 1]
            const nextRetryAt = new Date(Date.now() + minutes * 60_000).toISOString()
            const lastError = error instanceof Error ? error.message : '历史数据更新失败'
            const lastSuccessAt = previous?.lastSuccessAt ?? null
            catalog.saveState({ taskKey, lastAttemptAt, lastSuccessAt, retryCount, nextRetryAt, lastError })
            log.warn({ taskKey, lastError, nextRetryAt }, '基金历史采集失败，保留已有数据')
        }).finally(() => pending.delete(taskKey))
        pending.set(taskKey, task)
        return task
    }

    async function updateBars(base: string, code: string, market: string, latest: string | null, end: string) {
        const previous = store.source(code)
        async function update(source: BarSource) {
            const start = previous === source && latest ? latest : '1990-01-01'
            const bars = await fetchDailyBars(base, code, start, end, market, source, signal)
            signal.throwIfAborted()
            store.saveBars(code, bars, source)
        }

        const until = catalog.getState(limitKey)?.nextRetryAt
        if (!until || Date.parse(until) <= Date.now()) {
            try {
                await update('eastmoney')
                return
            } catch (error) {
                signal.throwIfAborted()
                if (error instanceof HistoryRateLimitError) {
                    const nextRetryAt = new Date(Date.now() + 40 * 60_000).toISOString()
                    catalog.saveState({
                        taskKey: limitKey, lastAttemptAt: new Date().toISOString(), lastSuccessAt: null,
                        retryCount: 1, nextRetryAt, lastError: error.message
                    })
                }
                log.warn({ code, err: error }, '东方财富日线不可用，尝试新浪')
            }
        }
        await update('sina')
    }

    return {
        async getIndexHistory(code: string) {
            const taskKey = 'index:' + code
            const { date, hour } = getBeijingDateTime()
            const end = hour >= 16 ? date : new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10)
            let points = store.indexPoints(code)
            const start = points.at(-1)?.date
            if (!start || start < end) {
                await refresh(taskKey, hourMs, async (base) => {
                    const rows = await fetchIndexHistory(base, code, start, end, signal)
                    signal.throwIfAborted()
                    store.saveIndexPoints(code, rows)
                })
                points = store.indexPoints(code)
            }
            const stale = catalog.getState(taskKey)?.lastError || !process.env.FUND_NAV_COLLECTOR_URL?.trim()
            const status: 'unavailable' | 'stale' | 'ready' = !points.length ? 'unavailable' : stale ? 'stale' : 'ready'
            return { status, points }
        },

        async getEvents(code: string) {
            if (!/^\d{6}$/.test(code)) throw new Error('基金代码须为六位数字')
            await refresh('events:' + code, 24 * hourMs, async (base) => {
                const data = await fetchPublicEvents(base, code, signal)
                signal.throwIfAborted()
                store.saveEvents(code, data)
            })
            return store.events(code)
        },

        getBarSource(code: string) {
            return store.source(code)
        },

        async getDailyBars(code: string) {
            const market = catalog.getEtfMarket(code)
            if (!market) return null
            const { date, hour } = getBeijingDateTime()
            const yesterday = new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10)
            const end = hour >= 16 ? date : yesterday
            // 重叠最后一日，兼容上游更正。未收盘时不缓存当日临时数据。
            const latest = store.latestDay(code)
            if (!latest || latest < end) {
                await refresh('klines:' + code, hourMs, (base) => updateBars(base, code, market, latest, end))
            }
            return store.bars(code)
        },

        async close() {
            controller.abort()
            await Promise.allSettled(pending.values())
        }
    }
}
