import type { FastifyBaseLogger } from 'fastify'
import { calculatePositions } from '../ledger/calculations.js'
import { isWeekday } from '../ledger/profit-history.js'
import type { LedgerStore } from '../ledger/store.js'
import { fetchNavHistory } from './nav-collector.js'
import { fetchTradingDays } from './trading-calendar.js'

const calendars = new Map<string, ReadonlySet<string>>()
const targets = new WeakMap<LedgerStore, string>()

/**
 * 读取调度最近检查的交易日，供仍持有的基金判断末尾净值是否缺失。
 *
 * @param store 当前服务的账本存储
 * @returns 尚未调度时返回空字符串
 */
export function historyTarget(store: LedgerStore): string {
    return targets.get(store) ?? ''
}

/**
 * 只读取已加载的年度日历，避免资产查询等待采集服务。
 *
 * @param date 北京日期
 * @returns 未覆盖的年份按工作日保守判断缺口
 */
export function isHistoryTradingDay(date: string): boolean {
    return knownTradingDay(date) ?? isWeekday(date)
}

/**
 * 仅在已知休市或有日历覆盖时给出明确交易状态。
 *
 * @param date 北京日期
 * @returns 无对应年度日历的工作日返回空值
 */
export function knownTradingDay(date: string): boolean | null {
    return calendars.get(date.slice(0, 4))?.has(date) ?? (isWeekday(date) ? null : false)
}

/**
 * 检查有效流水涉及的基金，按首笔交易和已有净值定位缺失区间。
 *
 * @param store 账本存储
 * @param userId 当前账本用户
 * @param url 采集器地址
 * @param end 最近应当已公布净值的日期
 * @param signal 关闭时停止发起请求和写入
 * @param log 用于记录单只基金采集失败
 * @returns 是否有请求失败需要短期重试，尚未发布的净值留待下一轮
 */
export async function backfillNavHistory(
    store: LedgerStore, userId: string, url: string, end: string, signal: AbortSignal, log: FastifyBaseLogger
): Promise<boolean> {
    const { trades, quotes } = store.getLedgerData(userId)
    const closed = new Set(calculatePositions(trades, quotes).filter((position) => position.shares === 0)
        .map((position) => position.fundCode))
    const ranges = new Map<string, { start: string; last: string }>()
    let earliest = end
    for (const { fundCode, date } of trades) {
        if (!/^\d{6}$/.test(fundCode) || date > end) continue
        ranges.set(fundCode, { start: ranges.get(fundCode)?.start ?? date, last: date })
        if (date < earliest) earliest = date
    }
    if (!ranges.size) return false

    for (let year = Number(end.slice(0, 4)); year >= Number(earliest.slice(0, 4)); year--) {
        if (signal.aborted) return false
        if (calendars.has(String(year))) continue
        const days = await fetchTradingDays(url, `${year}-01-01`, `${year}-12-31`, signal)
        if (!days?.size) break
        calendars.set(String(year), days)
    }

    let retry = false
    const through = Date.parse(end)
    for (let time = through; time >= Date.parse(earliest); time -= 86_400_000) {
        const date = new Date(time).toISOString().slice(0, 10)
        if (isHistoryTradingDay(date)) {
            targets.set(store, date)
            break
        }
    }
    for (const [code, { start, last }] of ranges) {
        if (signal.aborted) break
        const existing = new Set(store.getNavHistory(code, start).map((quote) => quote.navDate))
        let firstMissing = ''
        let lastMissing = ''
        for (let time = Date.parse(start); time <= through; time += 86_400_000) {
            const day = new Date(time).toISOString().slice(0, 10)
            if (!isHistoryTradingDay(day)) continue
            if (!existing.has(day)) {
                firstMissing ||= day
                lastMissing = day
            }
            if (closed.has(code) && day >= last) break
        }
        if (!firstMissing) continue
        try {
            const quotes = await fetchNavHistory(url, code, firstMissing, lastMissing, signal)
            if (signal.aborted) break
            if (quotes.length) {
                store.saveNavHistory(code, quotes.map(({ navDate, nav }) => ({ navDate, nav, source: 'confirmed' })))
            }
        } catch (error) {
            if (signal.aborted) break
            log.warn({ err: error, fundCode: code, firstMissing, lastMissing }, '历史净值补齐失败，保留已有净值并稍后重试')
            retry = true
        }
    }
    return retry
}
