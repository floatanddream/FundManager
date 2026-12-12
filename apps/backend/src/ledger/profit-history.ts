import type { ProfitHistoryRow } from '@fundmanager/contracts'
import { applyTradeToPositionBalance, cashAmountInCents, marketValueInCents } from './calculations.js'
import type { PositionBalance } from './calculations.js'
import type { Quote, Trade } from './types.js'

const initialBalance: PositionBalance = { units: 0n, costCents: 0n, realizedCents: 0n }

/**
 * 判断日期是否为周一至周五。
 *
 * @param date YYYY-MM-DD 日期
 * @returns 工作日返回 true
 */
export function isWeekday(date: string): boolean {
    const day = new Date(`${date}T00:00:00Z`).getUTCDay()
    return day !== 0 && day !== 6
}

/**
 * 计算确认净值日的历史持仓及盈亏。
 *
 * @remarks 交易按确认日期与创建时间排序，并计入其后的首个净值日。工作日净值缺口会将当日收益标记为空。
 * @param trades 基金全部交易
 * @param quotes 按日期升序排列的确认净值
 * @param isTradingDate 判断日期是否为交易日，未提供时按周一至周五估算
 * @returns 按确认净值日升序排列的每日持仓与盈亏
 */
export function calculateProfitHistory(
    trades: Trade[],
    quotes: Quote[],
    isTradingDate: (date: string) => boolean = isWeekday
): ProfitHistoryRow[] {
    const orderedTrades = trades.filter((trade) => !trade.voided).toSorted((left, right) => {
        return left.date.localeCompare(right.date) || left.createdAt.localeCompare(right.createdAt)
    })
    if (!orderedTrades.length) return []

    const rows: ProfitHistoryRow[] = []
    let balance = { ...initialBalance }
    let tradeIndex = 0
    let previousTotalCents = 0n
    let previousQuoteDate: string | null = null

    for (const quote of quotes) {
        if (quote.navDate < orderedTrades[0].date) continue
        let buyAmount = 0n
        let sellAmount = 0n
        let cashDividend = 0n
        let reinvestmentAmount = 0n
        const tradeIds: string[] = []

        while (tradeIndex < orderedTrades.length && orderedTrades[tradeIndex].date <= quote.navDate) {
            const trade = orderedTrades[tradeIndex]
            tradeIndex += 1

            tradeIds.push(trade.id)
            if (trade.type === 'buy') buyAmount += cashAmountInCents(trade)
            if (trade.type === 'sell') sellAmount += cashAmountInCents(trade)
            if (trade.type === 'cash_dividend') cashDividend += BigInt(Math.round(trade.dividendAmount * 100))
            if (trade.type === 'dividend_reinvestment') reinvestmentAmount += BigInt(Math.round(trade.dividendAmount * 100))
            balance = applyTradeToPositionBalance(balance, trade)
        }

        const shares = Number(balance.units) / 1_000_000
        const cost = Number(balance.costCents) / 100
        const valueCents = marketValueInCents(balance.units, quote.nav)
        const holdingCents = valueCents - balance.costCents
        const totalCents = holdingCents + balance.realizedCents
        const gapStartDate = previousQuoteDate ?? orderedTrades[0].date
        const gapContainsTradingDay = hasTradingGap(gapStartDate, quote.navDate, isTradingDate, previousQuoteDate === null)

        rows.push({
            date: quote.navDate,
            nav: quote.nav,
            shares,
            cost,
            unitCost: calculateUnitCost(shares, cost),
            value: Number(valueCents) / 100,
            holdingProfit: Number(holdingCents) / 100,
            realizedProfit: Number(balance.realizedCents) / 100,
            totalProfit: Number(totalCents) / 100,
            dailyProfit: gapContainsTradingDay ? null : Number(totalCents - previousTotalCents) / 100,
            buyAmount: Number(buyAmount) / 100,
            sellAmount: Number(sellAmount) / 100,
            cashDividend: Number(cashDividend) / 100,
            reinvestmentAmount: Number(reinvestmentAmount) / 100,
            tradeIds
        })
        previousQuoteDate = quote.navDate
        previousTotalCents = totalCents
    }
    return rows
}

/**
 * 计算每份持仓成本。
 *
 * @param shares 当前持有份额
 * @param cost 当前持仓成本
 * @returns 保留八位小数的单位成本，清仓时返回 null
 */
export function calculateUnitCost(shares: number, cost: number): number | null {
    if (shares <= 0) return null
    return Math.round((cost / shares + Number.EPSILON) * 100_000_000) / 100_000_000
}

/**
 * 确定两个估值时点之间是否缺少确认净值，避免将多日的变动算成一天的收益。
 *
 * @param previousDate 上一净值日或首次建仓日
 * @param currentDate 当前估值日期，不检查当天
 * @param isTradingDate 交易日判断函数
 * @param includeStart 尚无确认净值时从建仓日开始检查
 * @returns 任一预期交易日缺少净值时返回 true
 */
export function hasTradingGap(
    previousDate: string, currentDate: string, isTradingDate: (date: string) => boolean, includeStart: boolean
): boolean {
    const date = new Date(`${previousDate}T00:00:00Z`)
    if (!includeStart) date.setUTCDate(date.getUTCDate() + 1)
    while (date.toISOString().slice(0, 10) < currentDate) {
        if (isTradingDate(date.toISOString().slice(0, 10))) return true
        date.setUTCDate(date.getUTCDate() + 1)
    }
    return false
}
