import type { FastifyBaseLogger } from 'fastify'
import type { LedgerStore } from '../ledger/store.js'
import type { IndustryReport } from '@fundmanager/contracts'
import { fetchPortfolio } from './portfolio.js'
import { fetchIndustryReport } from './industries.js'
import { getHeldFundCodes } from './confirmed-nav-sync.js'

interface SyncIndustryReportsOptions {
    store: LedgerStore;    //账本持久化接口(必填)

    userId: string;    //当前使用的账本编号(必填)

    collectorUrl: string;    //采集服务地址(必填)

    signal: AbortSignal;    //服务关闭时取消当前同步(必填)

    log: FastifyBaseLogger;    //失败日志记录器(必填)

    onlyMissing?: boolean;    //仅同步本地尚无行业报告的基金(非必填)

    delay?: (milliseconds: number, signal: AbortSignal) => Promise<void>;    //重试等待函数(非必填)
}

/**
 * 同步当前账本持有基金的最新行业报告，单只基金失败时继续处理其余基金。
 *
 * @param options 当前账本、采集器地址、取消信号和日志记录器
 * @returns 新增或更新报告数量、无披露数量及最终失败数量
 */
export async function syncIndustryReports(options: SyncIndustryReportsOptions): Promise<{
    updated: number;    //更新报告数(必填)

    unchanged: number;    //未变化报告数(必填)

    noData: number;    //暂无报告数(必填)

    failed: number;    //重试后失败数(必填)
}> {
    const result = { updated: 0, unchanged: 0, noData: 0, failed: 0 }
    const delay = options.delay ?? waitForRetry
    const { store, userId, collectorUrl, signal, onlyMissing, log } = options
    type Task = { fundCode: string; kind: 'portfolio' | 'official' }
    let queue: Task[] = []
    for (const fundCode of getHeldFundCodes(store, userId)) {
        if (!onlyMissing || !store.getIndustryReport(fundCode)) queue.push({ fundCode, kind: 'official' })
        if (!onlyMissing || !store.getAllocation(fundCode) || !store.getStockReport(fundCode, false)) {
            queue.push({ fundCode, kind: 'portfolio' })
        }
    }
    for (const wait of [0, 60_000, 180_000]) {
        if (!queue.length || signal.aborted) break
        if (wait) await delay(wait, signal)
        const failed: Task[] = []
        for (const task of queue) {
            if (signal.aborted) break
            const { fundCode, kind } = task
            try {
                if (kind === 'portfolio') {
                    const data = await fetchPortfolio(collectorUrl, fundCode, signal)
                    if (signal.aborted) break
                    if (data.allocations.length) {
                        store.savePortfolio(fundCode, data)
                        result.updated++
                    } else {
                        result.noData++
                    }
                    if (data.retryHoldings) throw new Error('资产配置已保留，股票持仓待重试')
                    continue
                }
                const report = await fetchIndustryReport(collectorUrl, fundCode, signal)
                if (signal.aborted) break
                if (!report) {
                    result.noData++
                    continue
                }
                const current = store.getIndustryReport(fundCode)
                if (current?.reportDate === report.reportDate && sameIndustryReport(current, report)) {
                    result.unchanged++
                } else {
                    store.saveIndustryReport(report)
                    result.updated++
                }
            } catch (error) {
                if (signal.aborted) break
                failed.push(task)
                log.warn({ err: error, fundCode, kind }, '基金披露同步失败，保留已有报告')
            }
        }
        queue = failed
    }
    result.failed = queue.length
    return result
}

// 报告期和行业名称都一致时复用现有缓存记录。
function sameIndustryReport(left: IndustryReport, right: IndustryReport): boolean {
    return left.industries.length === right.industries.length
        && left.industries.every((industry, index) => industry.name === right.industries[index]?.name
            && industry.weight === right.industries[index]?.weight)
}

// 服务关闭时取消等待，避免关闭流程被定时重试阻塞。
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
