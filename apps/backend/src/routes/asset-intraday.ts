import type { IntradayHistoryResponse } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { knownTradingDay, isHistoryTradingDay } from '../funds/nav-history.js'
import { getBeijingDateTime } from '../funds/trading-calendar.js'
import { calculateIntradayValuation, calculatePosition } from '../ledger/calculations.js'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { calculateProfitHistory, hasTradingGap } from '../ledger/profit-history.js'
import { sendFailure, success } from '../response.js'

interface IntradayRequest {
    Params: { fundCode: string };    //基金代码(必填)

    Querystring: { date?: string };    //需要查看的估值日期，未提供时选择最近交易日(非必填)
}

/** 注册指定交易日的基金盘中估值历史查询接口。 */
const assetIntraday: FastifyPluginAsync = async (fastify) => {
    fastify.get<IntradayRequest>('/api/assets/:fundCode/intraday', {
        preHandler: authenticateLedger,
        schema: {
            params: {
                type: 'object',
                required: ['fundCode'],
                properties: { fundCode: { type: 'string', pattern: '^[0-9A-Za-z]{1,20}$' } }
            },
            querystring: {
                type: 'object',
                properties: { date: { type: 'string', format: 'date' } }
            }
        }
    }, getAssetIntraday)
}

/**
 * 查询指定基金某日保存的估值点及其对应的个人日收益。
 *
 * @param request 账本身份、基金代码和可选估值日期
 * @param reply 未配置账本、基金无有效交易或日期在未来时设置错误状态
 * @returns 日期、相邻可查看交易日、当日确认净值及升序估值点
 * @remarks 只读取账本和本地行情；显式日期没有估值时仍返回该日期，不改查其他日期。
 */
async function getAssetIntraday(
    request: FastifyRequest<IntradayRequest>, reply: FastifyReply
) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return ledgerNotConfigured(reply)

    const { fundCode } = request.params
    const now = getBeijingDateTime()
    const estimatesDates = store.listIntradayDates(fundCode)
    const requestedDate = request.query.date
    if (requestedDate && requestedDate > now.date) {
        return sendFailure(reply, 400, 'INVALID_REQUEST', '盘中估值查询日期不能晚于今天')
    }

    const date = requestedDate ?? chooseDefaultDate(now.date, now.hour, now.minute, estimatesDates)
    const activeTrades = store.getFundData(request.ledgerUserId, fundCode).trades
        .filter((trade) => !trade.voided).toSorted((left, right) => left.date.localeCompare(right.date)
            || left.createdAt.localeCompare(right.createdAt))
    if (!activeTrades.length) {
        return sendFailure(reply, 404, 'FUND_NOT_FOUND', `账本中没有基金 ${fundCode} 的有效交易`)
    }
    const trades = activeTrades.filter((trade) => trade.date <= date)

    const estimates = store.listIntradayEstimates(fundCode, date)
    const historyDates = store.getNavHistory(fundCode, trades[0]?.date ?? date)
    const confirmedNav = historyDates.find((quote) => quote.navDate === date)?.nav ?? null
    const tradingDay = knownTradingDay(date) ?? (estimatesDates.includes(date) ? true : null)
    const previousHistory = trades.length
        ? calculateProfitHistory(trades, historyDates.filter((quote) => quote.navDate < date), isHistoryTradingDay).at(-1)
        : undefined
    const missing = !trades.length || hasTradingGap(
        previousHistory?.date ?? trades[0].date, date, isHistoryTradingDay, !previousHistory
    )
    const dailyProfitBaseCents = missing ? null : Math.round((previousHistory?.totalProfit ?? 0) * 100)
    const position = trades.length ? calculatePosition(trades, null) : null

    const points = estimates.map(({ estimatedAt, nav, changePercent }) => {
        let dailyProfit: number | null = null
        if (position && position.shares > 0 && dailyProfitBaseCents !== null) {
            const valuation = calculateIntradayValuation(position, nav)
            const totalProfitCents = Math.round((valuation.holdingProfit + position.realizedProfit) * 100)
            dailyProfit = (totalProfitCents - dailyProfitBaseCents) / 100
        }
        return { estimatedAt, nav, changePercent, dailyProfit }
    })

    const data: IntradayHistoryResponse = {
        fundCode,
        date,
        previousDate: findAdjacentTradingDate(date, -1, estimatesDates, now.date),
        nextDate: findAdjacentTradingDate(date, 1, estimatesDates, now.date),
        isTradingDay: tradingDay,
        confirmedNav,
        points
    }
    return success(data, `已查询基金 ${fundCode} 在 ${date} 的盘中估值，共 ${points.length} 个数据点`)
}

// 开盘前回到前一交易日；开盘后优先使用今天，休市时沿用最近保存的估值日期。
function chooseDefaultDate(today: string, hour: number, minute: number, estimateDates: string[]): string {
    const beforeOpen = hour < 9 || (hour === 9 && minute < 30)
    const cutoff = beforeOpen ? shiftDate(today, -1) : today
    if (!beforeOpen && knownTradingDay(today) === true) return today

    for (let offset = 0; offset < 370; offset += 1) {
        const candidate = shiftDate(cutoff, -offset)
        const calendarStatus = knownTradingDay(candidate)
        if (calendarStatus === true) return candidate
        if (calendarStatus === null && estimateDates.includes(candidate)) return candidate
    }
    return estimateDates.filter((date) => date <= cutoff).at(-1) ?? cutoff
}

// 优先用进程内日历找相邻交易日，日历未覆盖时退回已有估值日期。
function findAdjacentTradingDate(
    date: string, direction: -1 | 1, estimateDates: string[], today: string
): string | null {
    for (let offset = 1; offset <= 370; offset += 1) {
        const candidate = shiftDate(date, direction * offset)
        if (candidate > today) return null
        const calendarStatus = knownTradingDay(candidate)
        if (calendarStatus === true || (calendarStatus === null && estimateDates.includes(candidate))) return candidate
    }
    const adjacent = estimateDates.filter((candidate) => candidate <= today
        && (direction < 0 ? candidate < date : candidate > date))
    return direction < 0 ? adjacent.at(-1) ?? null : adjacent[0] ?? null
}

// 按 UTC 日历移动日期，避免机器本地时区影响估值日期。
function shiftDate(date: string, days: number): string {
    const value = new Date(`${date}T00:00:00.000Z`)
    value.setUTCDate(value.getUTCDate() + days)
    return value.toISOString().slice(0, 10)
}

export default assetIntraday
