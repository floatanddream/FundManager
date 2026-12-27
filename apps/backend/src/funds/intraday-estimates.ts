import type { FastifyBaseLogger } from 'fastify'
import type { LedgerStore } from '../ledger/store.js'
import type { IntradayEstimate } from '../ledger/types.js'
import { acceptEstimate } from '../alerts/process-market.js'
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

    return validateEstimate(payload.estimate, fundCode)
}

// 单只与批量请求共用相同的报价校验。
function validateEstimate(value: unknown, fundCode: string): IntradayEstimate {
    if (typeof value !== 'object' || value === null) {
        throw new Error('盘中估值响应格式无效')
    }
    const { nav, changePercent, tradeDate, estimatedAt, fundCode: returnedCode } = value as Partial<IntradayEstimate>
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
 * 按批采集当日估值。个别基金失败时由下一批补查，同批其余基金继续处理。
 *
 * @param store 当前后端使用的账本存储
 * @param collectorUrl 采集服务地址
 * @param fundCodes 需要监测的基金代码
 * @param tradeDate 当前采集批次的北京时间交易日
 * @param signal 服务关闭时取消本批采集
 * @param log 用于记录单只基金的采集错误
 * @param previousDay 交易日历提供的前一交易日，缺失时暂停日涨跌幅判断
 */
export async function syncIntradayEstimates(
    store: LedgerStore, collectorUrl: string, fundCodes: string[], tradeDate: string, signal: AbortSignal, log: FastifyBaseLogger,
    previousDay?: string
): Promise<boolean> {
    const codes = [...new Set(fundCodes)]
    let failed = false
    for (let index = 0; index < codes.length; index += 50) {
        if (signal.aborted) {
            return failed
        }
        const batch = codes.slice(index, index + 50)
        try {
            const response = await fetch(new URL('/v1/funds/intraday-estimates', collectorUrl), {
                method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fundCodes: batch }),
                signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]), redirect: 'error'
            })
            if (!response.ok) throw new Error(`批量盘中估值请求失败，HTTP ${response.status}`)
            const payload: unknown = await response.json()
            if (typeof payload !== 'object' || payload === null || !('estimates' in payload)
                || typeof payload.estimates !== 'object' || payload.estimates === null) {
                throw new Error('批量盘中估值响应格式无效')
            }
            const estimates = payload.estimates as Record<string, unknown>
            for (const fundCode of batch) {
                if (signal.aborted) break
                if (estimates[fundCode] == null) continue
                try {
                    const estimate = validateEstimate(estimates[fundCode], fundCode)
                    if (estimate.tradeDate === tradeDate) acceptEstimate(store, estimate, new Date(), previousDay)
                } catch (error) {
                    failed = true
                    log.warn({ err: error, fundCode, tradeDate }, '盘中估值暂时无法同步，将在下一批补查')
                }
            }
        } catch (error) {
            if (!signal.aborted) {
                failed = true
                log.warn({ err: error, count: batch.length, tradeDate }, '批量盘中估值暂时无法同步，将在下一批补查')
            }
        }
    }
    return failed
}
