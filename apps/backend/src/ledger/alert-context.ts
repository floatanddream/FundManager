import type { FastifyInstance } from 'fastify'
import { fetchTradingDays, getBeijingDateTime, isTradingDay } from '../funds/trading-calendar.js'

export interface AlertContext {
    now: Date;    //服务端判断时刻(必填)

    validSince: Date | null;    //有效报价时间下限，休市或日历未知时为空(必填，可为空)

    market: 'open' | 'closed' | 'unknown';    //交易时段状态(必填)

    previousDay?: string;    //日历可确认的上一交易日(非必填)
}

// 已确认交易日内按北京时间划分上午及下午时段。
function sessionStart(now: Date): number | null {
    const { date, hour, minute } = getBeijingDateTime(now)
    const clock = hour * 100 + minute
    const opening = clock >= 930 && clock <= 1130 ? '09:30' : clock >= 1300 && clock <= 1500 ? '13:00' : null
    return opening ? Date.parse(date + 'T' + opening + ':00+08:00') : null
}

/** 调用方先核对交易日。盘中复验前报价有效期为五分钟，午后不能沿用早盘报价。 */
export function estimateValidSince(now: Date): Date | null {
    const opening = sessionStart(now)
    return opening === null ? null : new Date(Math.max(opening, now.getTime() - 5 * 60_000))
}

/** 查询交易日与前一交易日。跨年日历缺失时仍单独核实当日，避免阻塞绝对值预警。 */
export async function alertTradingDays(url: string, date: string, signal?: AbortSignal) {
    const start = new Date(date)
    start.setUTCDate(start.getUTCDate() - 30)
    const days = await fetchTradingDays(url, start.toISOString().slice(0, 10), date, signal)
    const trading = days ? days.has(date) : await isTradingDay(url, date, signal)
    const previousDay = days ? [...days].filter((day) => day < date).sort().at(-1) : undefined
    return { trading, previousDay }
}

/** 查询当前交易日历，等待期间跨过收盘时间时不再允许刷新。 */
export async function getAlertContext(): Promise<AlertContext> {
    const started = new Date()
    const opening = sessionStart(started)
    if (!opening) return { now: started, validSince: null, market: 'closed' }
    const { date } = getBeijingDateTime(started)
    const url = process.env.FUND_NAV_COLLECTOR_URL?.trim()
    const { trading, previousDay } = url ? await alertTradingDays(url, date) : { trading: null, previousDay: undefined }
    const now = new Date()
    if (sessionStart(now) !== opening) return { now, validSince: null, market: 'closed' }
    if (!trading) return { now, validSince: null, market: trading === false ? 'closed' : 'unknown' }
    const validSince = estimateValidSince(now)
    return { now, validSince, market: 'open', previousDay }
}

/** 优先使用基金目录，允许目录尚未同步时查看本人账本已有基金。 */
export function findAlertFund(server: FastifyInstance, userId: string, fundCode: string): string | null {
    return server.catalogStore?.getFund(fundCode)?.fundName
        ?? server.ledgerStore?.listTrades(userId, fundCode).find((trade) => !trade.voided)?.fundName
        ?? null
}
