import fp from 'fastify-plugin'
import { alertTradingDays } from '../ledger/alert-context.js'
import { backfillNavHistory } from '../funds/nav-history.js'
import { syncConfirmedNavs } from '../funds/confirmed-nav-sync.js'
import { syncIntradayEstimates } from '../funds/intraday-estimates.js'
import { fetchNavHistory } from '../funds/nav-collector.js'
import { fetchTradingDays, getBeijingDateTime, isTradingDay } from '../funds/trading-calendar.js'

const tickInterval = 60_000
const dateLookbackDays = 30
const retryOnCloseMessage = '确认净值同步随服务关闭'

/** 在服务启动后按北京时间触发确认净值与盘中估值同步，并在关闭时取消任务。 */
export default fp(async (fastify) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let currentTask: AbortController | undefined
    let running = false
    let closed = false
    let lastConfirmedSlot = ''
    let lastIntradaySlot = ''
    let historyDue = true
    let historyRetries = 0
    let retryAfter = 0
    let intradayRetryAfter = 0
    let intradayFailures = 0
    const previousNavRetry = new Map<string, number>()

    fastify.addHook('onResponse', async (request, reply) => {
        if (reply.statusCode >= 300 || request.method === 'GET') return
        const route = request.routeOptions.url ?? ''
        if (route === '/api/trades' || route === '/api/trades/:id' || route.endsWith('/confirm')) {
            historyDue = true
        }
    })

    const stop = () => {
        closed = true
        if (timer) {
            clearTimeout(timer)
            timer = undefined
        }
        currentTask?.abort(new Error(retryOnCloseMessage))
    }

    fastify.addHook('onListen', async () => {
        void runStartupCatchup()
        scheduleTick()
    })
    fastify.addHook('preClose', async () => stop())

    function scheduleTick(): void {
        if (closed) {
            return
        }
        timer = setTimeout(() => {
            if (!closed) {
                void runScheduledSlot().finally(() => {
                    if (!closed) {
                        scheduleTick()
                    }
                })
            }
        }, tickInterval - (Date.now() % tickInterval) + 5)
    }

    async function runStartupCatchup(): Promise<void> {
        if (running) {
            return
        }
        const collectorUrl = process.env.FUND_NAV_COLLECTOR_URL?.trim()
        const userId = process.env.FUND_LEDGER_USER_ID
        const store = fastify.ledgerStore
        if (!collectorUrl || !userId || !store) {
            return
        }

        const controller = new AbortController()
        currentTask = controller
        running = true
        try {
            const { date, hour, minute } = getBeijingDateTime()
            let includeToday = false
            if (hour > 20 || (hour === 20 && minute >= 30)) {
                const isTodayTradingDay = await isTradingDay(collectorUrl, date, controller.signal)
                if (isTodayTradingDay === null) {
                    fastify.log.warn({ date }, '交易日历不可用，启动补查将只检查最近已知交易日')
                }
                includeToday = isTodayTradingDay === true
            }
            const targetDate = await findLatestTradingDate(collectorUrl, date, includeToday, controller.signal)
            if (targetDate && !controller.signal.aborted) {
                await syncConfirmedNavs({ store, collectorUrl, targetDate, signal: controller.signal, log: fastify.log })
            }
            await runHistory(collectorUrl, userId, store, controller.signal)
        } catch (error) {
            if (!controller.signal.aborted) {
                fastify.log.warn({ err: error }, '启动时补查最近确认净值失败')
            }
        } finally {
            if (currentTask === controller) {
                currentTask = undefined
            }
            running = false
        }
    }

    async function runScheduledSlot(): Promise<void> {
        if (running) {
            return
        }
        const collectorUrl = process.env.FUND_NAV_COLLECTOR_URL?.trim()
        const userId = process.env.FUND_LEDGER_USER_ID
        const store = fastify.ledgerStore
        if (!collectorUrl || !userId || !store) {
            return
        }

        const beijing = getBeijingDateTime()
        const slot = `${beijing.date}T${String(beijing.hour).padStart(2, '0')}:${String(beijing.minute).padStart(2, '0')}`
        const controller = new AbortController()
        currentTask = controller
        running = true
        try {
            if (isConfirmedNavSyncTime(beijing.hour, beijing.minute) && slot !== lastConfirmedSlot) {
                lastConfirmedSlot = slot
                historyDue = true
                await runConfirmedSlot(collectorUrl, store, beijing.date, beijing.hour, controller.signal)
            }

            const intradayDue = isIntradaySyncTime(beijing.hour, beijing.minute) && slot !== lastIntradaySlot
            const retryDue = intradayRetryAfter > 0 && Date.now() >= intradayRetryAfter
            if (!controller.signal.aborted && isMarketSession(beijing.hour, beijing.minute)
                && (intradayDue || retryDue) && Date.now() >= intradayRetryAfter) {
                lastIntradaySlot = slot
                const failed = await runIntradaySlot(collectorUrl, store, beijing.date, controller.signal)
                intradayFailures = failed ? intradayFailures + 1 : 0
                // 调度器按整分钟唤醒，按本轮所在分钟计算下一次重试，避免网络耗时多推迟一分钟。
                const minuteStart = Math.floor(Date.now() / tickInterval) * tickInterval
                intradayRetryAfter = failed ? minuteStart + [1, 3, 5][Math.min(intradayFailures - 1, 2)] * tickInterval : 0
            }
            if (historyDue || (retryAfter && Date.now() >= retryAfter)) {
                await runHistory(collectorUrl, userId, store, controller.signal)
            }
        } catch (error) {
            if (!controller.signal.aborted) {
                fastify.log.warn({ err: error }, '定时净值同步任务失败')
            }
        } finally {
            if (currentTask === controller) {
                currentTask = undefined
            }
            running = false
        }
    }

    // 合并本分钟内的交易变更，采集期间的新变更留给下一轮。
    async function runHistory(
        url: string, userId: string, store: NonNullable<typeof fastify.ledgerStore>, signal: AbortSignal
    ): Promise<void> {
        if (signal.aborted) return
        if (historyDue) historyRetries = 0
        historyDue = false
        retryAfter = 0
        const { date, hour, minute } = getBeijingDateTime()
        const end = hour * 60 + minute >= 20 * 60 + 30 ? date : addDays(date, -1)
        const failed = await backfillNavHistory(store, userId, url, end, signal, fastify.log)
        if (failed && historyRetries < 2) {
            retryAfter = Date.now() + (historyRetries === 0 ? 60_000 : 180_000)
            historyRetries++
        }
    }

    async function runConfirmedSlot(
        collectorUrl: string,
        store: NonNullable<typeof fastify.ledgerStore>,
        today: string,
        hour: number,
        signal: AbortSignal
    ): Promise<void> {
        let targetDate: string | undefined
        if (hour === 9) {
            targetDate = await findLatestTradingDate(collectorUrl, today, false, signal)
        } else {
            const isTodayTradingDay = await isTradingDay(collectorUrl, today, signal)
            if (isTodayTradingDay === null) {
                fastify.log.warn({ date: today }, '交易日历不可用，跳过本次确认净值同步')
            } else if (isTodayTradingDay) {
                targetDate = today
            }
        }

        if (!targetDate) {
            return
        }
        if (signal.aborted) {
            return
        }
        await syncConfirmedNavs({ store, collectorUrl, targetDate, signal, log: fastify.log })
    }

    async function runIntradaySlot(
        collectorUrl: string,
        store: NonNullable<typeof fastify.ledgerStore>,
        tradeDate: string,
        signal: AbortSignal
    ): Promise<boolean> {
        const { trading: tradingDay, previousDay } = await alertTradingDays(collectorUrl, tradeDate, signal)
        if (tradingDay === null) {
            fastify.log.warn({ tradeDate }, '交易日历不可用，跳过本次盘中估值同步')
            return false
        }
        if (!tradingDay) {
            return false
        }
        if (signal.aborted) {
            return false
        }
        const { held, intraday, daily } = store.getMonitoringFunds()
        const fundCodes = [...new Set([...held, ...intraday])].filter((code) => /^\d{6}$/.test(code))
        if (previousDay) {
            for (const fundCode of new Set(daily)) {
                if (signal.aborted) break
                if (!/^\d{6}$/.test(fundCode) || store.getNavOnDate(fundCode, previousDay)) continue
                const key = `${tradeDate}:${fundCode}`
                if (Date.now() < (previousNavRetry.get(key) ?? 0)) continue
                previousNavRetry.set(key, Date.now() + 30 * 60_000)
                try {
                    const quotes = await fetchNavHistory(collectorUrl, fundCode, previousDay, previousDay, signal)
                    if (!signal.aborted && quotes.length) {
                        store.saveNavHistory(fundCode, quotes.map(({ nav, navDate }) => ({ nav, navDate, source: 'confirmed' })))
                        previousNavRetry.delete(key)
                    }
                } catch (error) {
                    if (!signal.aborted) fastify.log.warn({ err: error, fundCode, previousDay }, '上一确认净值补齐失败，稍后重试')
                }
            }
        }
        for (const key of previousNavRetry.keys()) {
            if (!key.startsWith(`${tradeDate}:`)) previousNavRetry.delete(key)
        }
        return syncIntradayEstimates(store, collectorUrl, fundCodes, tradeDate, signal, fastify.log, previousDay)
    }

    // 分年查找最近交易日。新年日历未录入时，仍可补查已覆盖的上一年末。
    async function findLatestTradingDate(
        collectorUrl: string,
        today: string,
        includeToday: boolean,
        signal: AbortSignal
    ): Promise<string | undefined> {
        const endDate = includeToday ? today : addDays(today, -1)
        const startDate = addDays(endDate, -dateLookbackDays)
        let segmentEnd = endDate
        while (segmentEnd >= startDate) {
            const yearStart = `${segmentEnd.slice(0, 4)}-01-01`
            const segmentStart = startDate > yearStart ? startDate : yearStart
            const segment = await fetchTradingDays(collectorUrl, segmentStart, segmentEnd, signal)
            if (signal.aborted) {
                return undefined
            }
            if (segment === null) {
                fastify.log.warn({ startDate: segmentStart, endDate: segmentEnd }, '补查范围内的交易日历暂不可用')
            } else if (segment.size > 0) {
                return [...segment].sort().at(-1)
            }
            if (segmentStart === startDate) {
                break
            }
            segmentEnd = addDays(segmentStart, -1)
        }
        return undefined
    }
})

/**
 * 判断北京时间是否到达确认净值自动同步时刻。
 *
 * @param hour 北京时间小时
 * @param minute 北京时间分钟
 * @returns 09:00、20:30、22:00 或 23:30 返回 true
 */
export function isConfirmedNavSyncTime(hour: number, minute: number): boolean {
    return minute === 0 && hour === 9 || minute === 30 && hour === 20 || minute === 0 && hour === 22 || minute === 30 && hour === 23
}

/**
 * 判断北京时间是否位于盘中估值的五分钟采集时刻。
 *
 * @param hour 北京时间小时
 * @param minute 北京时间分钟
 * @returns 09:30–11:30 或 13:00–15:00 的五分钟刻度返回 true
 */
export function isIntradaySyncTime(hour: number, minute: number): boolean {
    if (minute % 5 !== 0) {
        return false
    }
    return isMarketSession(hour, minute)
}

// 重试也限制在交易时段内。
function isMarketSession(hour: number, minute: number): boolean {
    const minutes = hour * 60 + minute
    return minutes >= 9 * 60 + 30 && minutes <= 11 * 60 + 30
        || minutes >= 13 * 60 && minutes <= 15 * 60
}

// 以 UTC 日期组件进行日历加减，不受运行机器时区影响。
function addDays(value: string, amount: number): string {
    const date = new Date(`${value}T00:00:00.000Z`)
    date.setUTCDate(date.getUTCDate() + amount)
    return date.toISOString().slice(0, 10)
}
