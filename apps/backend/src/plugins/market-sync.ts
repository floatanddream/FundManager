import fp from 'fastify-plugin'
import type { FastifyBaseLogger } from 'fastify'
import { fetchTradingDays, getBeijingDate } from '../funds/trading-calendar.js'
import { syncMarketTask } from '../funds/catalog-sync.js'
import type { CatalogStore } from '../funds/catalog-types.js'

const tickIntervalMs = 60_000
const retryDelaysMs = [5, 15, 30, 60].map((minutes) => minutes * 60_000)
const quoteSlots = ['20:35', '22:05', '23:35']
let calendarFailure: { url: string; until: number } | undefined

interface CycleOptions {
    store: CatalogStore    //公共数据存储(必填)

    collectorUrl: string    //采集服务地址(必填)

    signal: AbortSignal    //关闭时取消本轮任务(必填)

    log: Pick<FastifyBaseLogger, 'info' | 'warn'>    //应用日志(必填)

    now?: Date    //指定调度时刻，默认系统时间(非必填)

    startup?: boolean    //仅后端启动后的首轮调度为真(非必填)

    runTask?: typeof syncMarketTask    //替换采集操作用于验证调度(非必填)
}

interface TaskResult {
    taskKey: string    //来源或标签标识(必填)

    changes?: number    //成功写入的变更数(非必填)

    error?: unknown    //失败原因(非必填)
}

/**
 * 按北京时间补齐已到期的任务。首次未完成基金目录采集时，暂缓行情和关联同步。
 *
 * @param options 存储、采集服务及本轮运行环境
 * @returns 实际尝试的任务及各自结果
 */
export async function runMarketSyncCycle(options: CycleOptions): Promise<TaskResult[]> {
    const { store, signal, collectorUrl } = options
    const now = options.now ?? new Date()
    const today = getBeijingDate(now)
    const results: TaskResult[] = []

    function daily(time: string): Date {
        const target = beijingTimeToUtc(today, time)
        return target <= now ? target : beijingTimeToUtc(shiftDate(today, -1), time)
    }

    async function attempt(taskKey: string, scheduledAt: Date | null): Promise<void> {
        if (signal.aborted) return
        const previous = store.getState(taskKey)
        const retryDue = previous?.nextRetryAt && Date.parse(previous.nextRetryAt) <= now.getTime()
        // 采集器升级后，首次同步曾返回 404 的目录仍需补齐，已有退避计划的任务继续按时重试。
        const needsBootstrap = options.startup && (taskKey === 'funds' || taskKey === 'tags' || taskKey === 'etfs')
            && !previous?.lastSuccessAt && !previous?.nextRetryAt
        const scheduled = scheduledAt && (!previous || Date.parse(previous.lastAttemptAt) < scheduledAt.getTime())
        if (previous && !needsBootstrap && !retryDue && !scheduled) return
        const result = await runTaskWithState(options, taskKey, options.now ?? new Date())
        results.push(result)
    }

    await Promise.all([attempt('funds', daily('06:00')), attempt('tags', daily('06:30'))])
    if (signal.aborted || !store.getState('funds')?.lastSuccessAt) return results

    const quoteTime = await latestQuoteSlot(collectorUrl, now, signal)
    await runWithConcurrency(['quotes:open', 'quotes:exchange', 'quotes:ranking'], 2, (key) => attempt(key, quoteTime))
    await attempt('etfs', daily('18:30'))
    if (signal.aborted || !store.getState('tags')?.lastSuccessAt) return results

    const tagTime = daily('07:00')
    await runWithConcurrency(store.listTags(), 2, (tag) => attempt('tag:' + tag.tagCode, tagTime))
    const tags = results.filter((result) => result.taskKey.startsWith('tag:'))
    if (tags.length) {
        const changes = tags.reduce((sum, result) => sum + (result.changes ?? 0), 0)
        options.log.info({ tasks: tags.length, changes, failures: tags.filter((tag) => tag.error).length }, '基金标签关联同步结束')
    }
    return results
}

/** 返回最近一个已到时的交易日行情或次晨补齐时刻。 */
async function latestQuoteSlot(collectorUrl: string, now: Date, signal: AbortSignal): Promise<Date | null> {
    const today = getBeijingDate(now)
    const start = shiftDate(today, -14)
    // 共享交易日历自带成功缓存，失败后五分钟再试，期间继续按北京时间尝试行情。
    const cooling = calendarFailure?.url === collectorUrl && calendarFailure.until > now.getTime()
    const calendar = cooling ? null : await fetchTradingDays(collectorUrl, start, today, signal)
    if (!cooling && !signal.aborted) {
        calendarFailure = calendar ? undefined : { url: collectorUrl, until: now.getTime() + 300_000 }
    }
    const dates = calendar ?? [shiftDate(today, -1), today]
    let latest: Date | null = null
    for (const date of dates) {
        const candidates = [...quoteSlots.map((slot) => beijingTimeToUtc(date, slot)),
            beijingTimeToUtc(shiftDate(date, 1), '09:05')]
        for (const candidate of candidates) {
            if (candidate.getTime() <= now.getTime() && (!latest || candidate > latest)) latest = candidate
        }
    }
    return latest
}

// 仅在任务结束时保存状态，防止重启后把中断的任务当成已经执行。
async function runTaskWithState(options: CycleOptions, taskKey: string, now: Date): Promise<TaskResult> {
    const runTask = options.runTask ?? syncMarketTask
    const previous = options.store.getState(taskKey)
    const retryCount = previous?.nextRetryAt ? previous.retryCount : 0
    try {
        const changes = await runTask(taskKey, options.store, options.collectorUrl, options.signal)
        if (options.signal.aborted) return { taskKey }
        options.store.saveState({
            taskKey,
            lastSuccessAt: now.toISOString(),
            lastAttemptAt: now.toISOString(),
            retryCount: 0,
            nextRetryAt: null,
            lastError: null
        })
        if (!taskKey.startsWith('tag:')) options.log.info({ taskKey, changes }, '全市场基金数据同步完成')
        return { taskKey, changes }
    } catch (error) {
        if (options.signal.aborted) return { taskKey }
        const retryable = typeof error === 'object' && error !== null && 'retryable' in error
            && error.retryable === true
        const failedRetryCount = retryCount + 1
        const delay = retryable ? retryDelaysMs[failedRetryCount - 1] : undefined
        const nextRetryAt = delay === undefined ? null : new Date((options.now?.getTime() ?? Date.now()) + delay).toISOString()
        const lastError = error instanceof Error ? error.message : String(error)
        options.store.saveState({
            taskKey,
            lastSuccessAt: previous?.lastSuccessAt ?? null,
            lastAttemptAt: now.toISOString(),
            retryCount: failedRetryCount,
            nextRetryAt,
            lastError
        })
        options.log.warn({ taskKey, retryCount: failedRetryCount, nextRetryAt, err: error }, '全市场基金数据同步失败')
        return { taskKey, error }
    }
}

/** 按固定并发上限运行独立同步任务，单个失败不会阻止其他任务。 */
async function runWithConcurrency<T>(
    items: T[],
    limit: number,
    operation: (item: T) => Promise<void>
): Promise<void> {
    let index = 0
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (index < items.length) {
            const item = items[index++]
            await operation(item)
        }
    })
    const results = await Promise.allSettled(workers)
    for (const result of results) {
        if (result.status === 'rejected') throw result.reason
    }
}

// 将北京时间时分转换成 UTC 时间戳。
function beijingTimeToUtc(date: string, value: string): Date {
    return new Date(`${date}T${value}:00+08:00`)
}

// 使用 UTC 日期组件平移天数，避免宿主机时区影响计划日期。
function shiftDate(value: string, days: number): string {
    const date = new Date(`${value}T00:00:00.000Z`)
    date.setUTCDate(date.getUTCDate() + days)
    return date.toISOString().slice(0, 10)
}

/** 启动基金目录和行情同步任务，并在关闭 Fastify 时取消正在进行的请求。 */
export default fp(async (fastify) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const controller = new AbortController()
    let activeCycle: Promise<void> | undefined

    fastify.addHook('onListen', async () => {
        if (fastify.catalogStore && process.env.FUND_NAV_COLLECTOR_URL?.trim()) tick(true)
    })

    fastify.addHook('preClose', async () => {
        if (timer) clearTimeout(timer)
        controller.abort()
        await activeCycle
    })

    function tick(startup = false): void {
        const collectorUrl = process.env.FUND_NAV_COLLECTOR_URL?.trim()
        const store = fastify.catalogStore
        const { signal } = controller
        if (!store || !collectorUrl || signal.aborted) return
        activeCycle = runMarketSyncCycle({ store, collectorUrl, signal, log: fastify.log, startup })
            .then(() => undefined)
            .catch((error: unknown) => {
                if (!signal.aborted) fastify.log.warn({ err: error }, '全市场基金同步调度失败')
            })
            .finally(() => {
                if (!signal.aborted) timer = setTimeout(tick, tickIntervalMs - Date.now() % tickIntervalMs)
            })
    }
})
