import type { FastifyBaseLogger } from 'fastify'
import type { LedgerStore } from '../ledger/store.js'
import type { IntradayEstimate } from '../ledger/types.js'
import { getBeijingDate } from './trading-calendar.js'

/**
 * 读取采集器估值并校验基金代码、数值和来源时间。
 *
 * @param collectorUrl 采集服务地址
 * @param fundCode 六位基金代码
 * @param signal 调用方的取消信号
 * @returns 无可用估值时返回空值，采集或校验失败时抛出异常
 */
export async function fetchEstimate(collectorUrl: string, fundCode: string, signal: AbortSignal): Promise<IntradayEstimate | null> {
    const url = new URL(`/v1/funds/${encodeURIComponent(fundCode)}/intraday-estimate`, collectorUrl)
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]), redirect: 'error' })
    if (!response.ok) {
        throw new Error(`盘中估值请求失败，HTTP ${response.status}`)
    }

    const payload: unknown = await response.json()
    if (typeof payload !== 'object' || payload === null || !('estimate' in payload)) {
        throw new Error('盘中估值响应缺少 estimate 字段')
    }
    if (payload.estimate === null) {
        return null
    }
    if (typeof payload.estimate !== 'object' || !payload.estimate) {
        throw new Error('盘中估值响应格式无效')
    }

    const { nav, changePercent, tradeDate, estimatedAt, fundCode: returnedCode } = payload.estimate as Partial<IntradayEstimate>
    if (returnedCode !== fundCode || typeof nav !== 'number' || !Number.isFinite(nav) || nav <= 0 || nav > 100_000
        || typeof changePercent !== 'number' || !Number.isFinite(changePercent)
        || typeof tradeDate !== 'string' || typeof estimatedAt !== 'string') {
        throw new Error('盘中估值的基金代码、数值或时间字段无效')
    }

    const instant = new Date(estimatedAt)
    if (!Number.isFinite(instant.getTime()) || instant.toISOString() !== estimatedAt || getBeijingDate(instant) !== tradeDate
        || instant.getTime() > Date.now()) {
        throw new Error('盘中估值时间与交易日不符或晚于当前时间')
    }

    return { fundCode, tradeDate, estimatedAt, nav, changePercent }
}

/**
 * 按基金采集当日估值。个别基金失败时由下一批补查，同批其余基金继续处理。
 *
 * @param store 当前后端使用的账本存储
 * @param collectorUrl 采集服务地址
 * @param fundCodes 按代码去重的当前持仓基金
 * @param tradeDate 当前采集批次的北京时间交易日
 * @param signal 服务关闭时取消本批采集
 * @param log 用于记录单只基金的采集错误
 */
export async function syncIntradayEstimates(
    store: LedgerStore, collectorUrl: string, fundCodes: string[], tradeDate: string, signal: AbortSignal, log: FastifyBaseLogger
): Promise<void> {
    for (const fundCode of fundCodes) {
        if (signal.aborted) {
            return
        }
        try {
            const estimate = await fetchEstimate(collectorUrl, fundCode, signal)
            if (!signal.aborted && estimate?.tradeDate === tradeDate) {
                store.saveIntradayEstimate(estimate)
            }
        } catch (error) {
            if (!signal.aborted) {
                log.warn({ err: error, fundCode, tradeDate }, '盘中估值暂时无法同步，将在下一批补查')
            }
        }
    }
}
