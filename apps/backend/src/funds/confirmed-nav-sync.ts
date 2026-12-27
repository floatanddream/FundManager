import type { FastifyBaseLogger } from 'fastify'
import { acceptConfirmedNav } from '../alerts/process-market.js'
import { calculatePositions } from '../ledger/calculations.js'
import type { LedgerStore } from '../ledger/store.js'
import { fetchConfirmedNav, isRetryableConfirmedNavError, type CollectedFundNav } from './nav-collector.js'

export interface ConfirmedNavSyncResult {
    updated: number;    //已更新净值数(必填)

    unchanged: number;    //净值未变化数(必填)

    skipped: number;    //已达到目标日期的持仓数(必填)

    noData: number;    //未返回目标日期净值的基金数(必填)

    failed: number;    //采集失败数(必填)
}

interface SyncConfirmedNavsOptions {
    store: LedgerStore;    //账本存储实例(必填)

    collectorUrl: string;    //采集服务地址(必填)

    targetDate: string;    //需要达到的净值日期(必填)

    signal: AbortSignal;    //服务关闭时用于中止当前任务(必填)

    log: FastifyBaseLogger;    //任务日志记录器(必填)

    delay?: (milliseconds: number, signal: AbortSignal) => Promise<void>;    //可替换的重试等待函数(非必填)
}

export interface SingleConfirmedNavResult {
    status: 'updated' | 'unchanged' | 'no_data';    //本只基金本次同步结果(必填)

    quote: CollectedFundNav | null;    //采集到并接受的确认净值(必填，可为空)
}

/**
 * 获取并保存一只基金的最新确认净值，供手动接口和批次同步共同使用。
 *
 * @param store 账本存储实例
 * @param collectorUrl 采集服务地址
 * @param fundCode 六位基金代码
 * @param minimumNavDate 可选的最低可接受净值日期
 * @param signal 可选的取消信号
 * @returns 写入、无变化或未达到目标日期的结果
 */
export async function syncSingleConfirmedNav(
    store: LedgerStore,
    collectorUrl: string,
    fundCode: string,
    minimumNavDate?: string,
    signal?: AbortSignal
): Promise<SingleConfirmedNavResult> {
    const quote = await fetchConfirmedNav(collectorUrl, fundCode, signal)
    if (!quote) {
        return { status: 'no_data', quote: null }
    }
    if (minimumNavDate && quote.navDate < minimumNavDate) {
        return { status: 'no_data', quote }
    }
    if (signal?.aborted) {
        return { status: 'no_data', quote: null }
    }
    const { updated } = acceptConfirmedNav(store, fundCode, { nav: quote.nav, navDate: quote.navDate, source: 'confirmed' }, new Date())
    return { status: updated ? 'updated' : 'unchanged', quote }
}

/**
 * 合并各账本持仓和日涨跌幅规则，为下一交易日准备确认净值。
 *
 * @remarks 每只基金失败后独立记录；仅目标日期或更新日期的净值会入库，旧日期等待下一轮。
 * @param options 当前账本、采集地址、目标净值日和取消信号
 * @returns 本轮更新、跳过、无数据与失败数量
 */
export async function syncConfirmedNavs(options: SyncConfirmedNavsOptions): Promise<ConfirmedNavSyncResult> {
    const result: ConfirmedNavSyncResult = { updated: 0, unchanged: 0, skipped: 0, noData: 0, failed: 0 }
    const { store, collectorUrl, targetDate, signal, log } = options
    const delay = options.delay ?? waitForRetry
    const { held, daily } = store.getMonitoringFunds()
    const retryQueues: string[][] = [[], []]
    for (const fundCode of new Set([...held, ...daily])) {
        if (signal.aborted) {
            break
        }
        if (!/^\d{6}$/.test(fundCode)) {
            continue
        }
        if (store.getNavHistory(fundCode, targetDate, 1).length) {
            result.skipped += 1
            continue
        }

        if (await syncOneFund(fundCode, 0)) {
            retryQueues[0].push(fundCode)
        }
    }

    for (let retryLevel = 0; retryLevel < retryQueues.length && !signal.aborted; retryLevel += 1) {
        const queue = retryQueues[retryLevel]
        if (queue.length === 0) {
            continue
        }
        try {
            await delay(retryLevel === 0 ? 60_000 : 180_000, signal)
        } catch {
            if (signal.aborted) {
                break
            }
            result.failed += queue.length
            log.warn({ targetDate, count: queue.length }, '确认净值重试等待失败，将在下一轮补查')
            continue
        }

        for (const fundCode of queue) {
            if (signal.aborted) {
                break
            }
            if (await syncOneFund(fundCode, retryLevel + 1)) {
                if (retryLevel + 1 < retryQueues.length) {
                    retryQueues[retryLevel + 1].push(fundCode)
                }
            }
        }
    }

    if (result.updated > 0) {
        log.info({ targetDate, ...result }, '确认净值自动同步完成')
    }
    return result

    // 处理一只基金，返回是否需要进入下一批重试队列。
    async function syncOneFund(fundCode: string, retryLevel: number): Promise<boolean> {
        try {
            const synced = await syncSingleConfirmedNav(store, collectorUrl, fundCode, targetDate, signal)
            if (signal.aborted) {
                return false
            }
            if (!synced.quote) {
                result.noData += 1
                return false
            }
            if (synced.status === 'no_data') {
                result.noData += 1
                log.info({ fundCode, targetDate, receivedDate: synced.quote.navDate }, '确认净值日期尚未达到目标，将在下一轮检查')
                return false
            }
            if (synced.status === 'updated') {
                result.updated += 1
            } else {
                result.unchanged += 1
            }
            return false
        } catch (error) {
            if (signal.aborted) {
                return false
            }
            if (isRetryableConfirmedNavError(error) && retryLevel < retryQueues.length) {
                log.warn({ err: error, fundCode, targetDate, retryLevel: retryLevel + 1 }, '确认净值请求暂时失败，将在本轮后续批次重试')
                return true
            }
            result.failed += 1
            log.warn({ err: error, fundCode, targetDate }, '确认净值同步失败，将在下一轮重试')
            return false
        }
    }
}

/**
 * 返回配置账本中仍持有且代码为六位数字的基金代码。
 *
 * @param store 账本存储实例
 * @param userId 当前配置账本的用户编号
 * @param skipConfirmedDate 跳过已达到该确认净值日期的基金，可省略
 * @returns 去重后的基金代码列表
 */
export function getHeldFundCodes(store: LedgerStore, userId: string, skipConfirmedDate?: string): string[] {
    const { trades, quotes } = store.getLedgerData(userId)
    return calculatePositions(trades, quotes)
        .filter((position) => position.shares > 0 && /^\d{6}$/.test(position.fundCode)
            && (!skipConfirmedDate || (quotes.get(position.fundCode)?.navDate ?? '') < skipConfirmedDate))
        .map((position) => position.fundCode)
}

// 按给定间隔等待，服务关闭时立即中止。
function waitForRetry(milliseconds: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) {
            reject(signal.reason)
            return
        }
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', abort)
            resolve()
        }, milliseconds)
        const abort = () => {
            clearTimeout(timer)
            reject(signal.reason)
        }
        signal.addEventListener('abort', abort, { once: true })
    })
}
