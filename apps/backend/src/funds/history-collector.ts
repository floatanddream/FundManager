import type { BarSource, DailyBar, PublicEvents } from '@fundmanager/contracts'
export type { BarSource, DailyBar, PublicEvents } from '@fundmanager/contracts'
import { isCalendarDate } from './trading-calendar.js'

/** 区分同一行情源的访问限制与单只基金的采集失败。 */
export class HistoryRateLimitError extends Error {}

function positive(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function validDate(value: unknown): value is string {
    return typeof value === 'string' && isCalendarDate(value)
}

async function read(base: string, code: string, path: string, signal: AbortSignal): Promise<Record<string, unknown>> {
    const url = new URL('/v1/funds/' + code + '/' + path, base)
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('采集服务地址协议无效')
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]) })
    if (!response.ok) {
        await response.body?.cancel()
        if (response.status === 429) throw new HistoryRateLimitError('基金历史采集请求受限，HTTP 429')
        throw new Error('基金历史采集失败，HTTP ' + response.status)
    }
    const body = await response.json()
    if (!body || typeof body !== 'object' || !('fundCode' in body) || body.fundCode !== code) {
        throw new Error('历史数据的基金代码不匹配')
    }
    return body
}

/** 校验整份公告后再替换本地记录，公告日可以晚于今天。 */
export async function fetchPublicEvents(base: string, code: string, signal: AbortSignal): Promise<PublicEvents> {
    const { dividends, splits } = await read(base, code, 'events', signal)
    if (!Array.isArray(dividends) || !Array.isArray(splits)) throw new Error('缺少分红或折算列表')
    for (const item of dividends) {
        if (!validDate(item?.recordDate) || !validDate(item.exDate) || !positive(item.cashPerShare)
            || !(item.paymentDate === null || validDate(item.paymentDate))) throw new Error('分红公告格式无效')
    }
    for (const item of splits) {
        if (!validDate(item?.date) || typeof item.kind !== 'string' || !item.kind.trim()
            || typeof item.ratio !== 'string' || !/^1:\d+(?:\.\d+)?$/.test(item.ratio)
            || !positive(Number(item.ratio.slice(2)))) throw new Error('份额折算记录无效')
    }
    return { dividends, splits }
}

/** 起止日均包含在内，交易所取自本地名单，只接受指定来源的升序不复权日线。 */
export async function fetchDailyBars(
    base: string, code: string, start: string, end: string, market: string, expected: BarSource, signal: AbortSignal
): Promise<DailyBar[]> {
    const query = new URLSearchParams({ start, end, market, source: expected })
    const { bars, source, adjust } = await read(base, code, 'klines?' + query, signal)
    if (source !== expected || adjust !== 'none' || !Array.isArray(bars) || !bars.length) {
        throw new Error('未获取到有效的不复权日线')
    }
    let previous = ''
    for (const bar of bars) {
        if (!validDate(bar?.date) || bar.date <= previous || bar.date < start || bar.date > end
            || ![bar.open, bar.high, bar.low, bar.close].every(positive)
            || bar.high < Math.max(bar.open, bar.close) || bar.low > Math.min(bar.open, bar.close)
            || !(bar.volumeLots === null || (positive(bar.volumeLots) && (source === 'sina' || Number.isSafeInteger(bar.volumeLots))))
            || !(bar.amount === null || positive(bar.amount))) throw new Error('ETF 日线日期、价格或量额无效')
        previous = bar.date
    }
    return bars
}
