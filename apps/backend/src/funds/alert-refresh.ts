import type { AlertContext } from '../ledger/alert-context.js'
import type { LedgerStore } from '../ledger/store.js'
import { getBeijingDate } from './trading-calendar.js'
import { fetchEstimate } from './intraday-estimates.js'

type RefreshResult = 'updated' | 'unchanged' | 'missing' | 'stale' | 'cached'

interface RefreshEntry {
    expiresAt: number;    //公共行情请求结果的失效时间(必填)

    result: Promise<RefreshResult>;    //同一基金共享的请求结果(必填)
}

const refreshCache = new WeakMap<LedgerStore, Map<string, RefreshEntry>>()
const refreshLifetime = 30_000

/**
 * 手动刷新公共估值，合并同一基金的并发请求，成功结果在 30 秒内复用。
 *
 * @remarks 调用方应先确认交易时段和有效报价起点。失败时保留已有行情，允许下次重试。
 * @param store 当前后端的公共行情存储
 * @param collectorUrl 采集服务地址
 * @param fundCode 六位基金代码
 * @param context 服务端计算的交易时段与报价时效
 * @returns 更新、无变化、缺数、过期或复用缓存的状态
 */
export async function refreshAlertEstimate(
    store: LedgerStore, collectorUrl: string, fundCode: string, context: AlertContext
): Promise<RefreshResult> {
    if (context.market !== 'open' || !context.validSince) return 'stale'
    let entries = refreshCache.get(store)
    if (!entries) {
        entries = new Map()
        refreshCache.set(store, entries)
    }
    const key = collectorUrl + '|' + fundCode
    const existing = entries.get(key)
    if (existing && existing.expiresAt > Date.now()) {
        const result = await existing.result
        return result === 'updated' || result === 'unchanged' ? 'cached' : result
    }
    const result = readAndSaveEstimate(store, collectorUrl, fundCode, context)
    const entry = { expiresAt: Date.now() + refreshLifetime, result }
    entries.set(key, entry)
    try {
        return await result
    } catch (error) {
        if (entries.get(key) === entry) entries.delete(key)
        throw error
    }
}

// 只保存当前交易时段的新报价，来源时间相同或倒序时保留已有记录。
async function readAndSaveEstimate(
    store: LedgerStore, collectorUrl: string, fundCode: string, context: AlertContext
): Promise<RefreshResult> {
    const quote = await fetchEstimate(collectorUrl, fundCode, new AbortController().signal)
    if (!quote) return 'missing'
    const instant = new Date(quote.estimatedAt)
    // 采集跨过整分钟时，返回的有效报价可能晚于请求开始时间。fetchEstimate 已排除未来报价。
    if (!context.validSince || quote.tradeDate !== getBeijingDate(context.now) || instant < context.validSince) return 'stale'
    const latest = store.getLastEstimate(fundCode)
    if (latest && latest.estimatedAt >= quote.estimatedAt) {
        return latest.estimatedAt === quote.estimatedAt ? 'unchanged' : 'stale'
    }
    store.saveIntradayEstimate(quote)
    return 'updated'
}
