import type {
    ComparisonPoint, DrawdownPoint, FundComparisonResponse, FundDrawdownResponse, FundNavPoint, TrendInterval
} from '@fundmanager/contracts'
import { sampleByInterval } from '../ledger/profit-trend.js'

interface WealthPoint {
    date: string    //净值日期(必填)

    wealth: number    //起点为 1 的累计收益指数(必填)
}

/** 包含区间首日前最近一个净值作基点。涨跌幅已计入分红与折算，中间缺数时拒绝跨日拼接。 */
export function selectAnalysisDays(history: FundNavPoint[], start: string, end: string) {
    const baseline = Math.max(0, history.findLastIndex((point) => point.date < start))
    return history.slice(baseline).filter((point) => point.date <= end)
}

function compound(days: FundNavPoint[]): WealthPoint[] | null {
    let wealth = 1
    const result = [{ date: days[0].date, wealth }]
    for (const { date, changePercent } of days.slice(1)) {
        if (changePercent === null || changePercent <= -100) return null
        wealth *= 1 + changePercent / 100
        result.push({ date, wealth })
    }
    return result
}

function percent(ratio: number) {
    return Math.round(ratio * 10000) / 100
}

/** 仅用共同日期定起止点，期间仍逐日复合基金收益，避免遗漏指数休市日的基金涨跌。 */
export function compareReturns(
    days: FundNavPoint[], prices: { date: string; close: number }[], interval: TrendInterval
): Pick<FundComparisonResponse, 'points' | 'status'> {
    const closes = new Map(prices.map(({ date, close }) => [date, close]))
    const start = days.findIndex(({ date }) => closes.has(date))
    const end = days.findLastIndex(({ date }) => closes.has(date))
    if (start < 0 || start >= end) return { status: 'empty', points: [] }

    const series = compound(days.slice(start, end + 1))
    if (!series) return { status: 'incomplete', points: [] }
    const base = closes.get(series[0].date)!
    const daily: ComparisonPoint[] = []
    for (const { date, wealth } of series) {
        const close = closes.get(date)
        if (close === undefined) continue
        const ratio = close / base
        daily.push({ date, fundReturn: percent(wealth - 1), indexReturn: percent(ratio - 1), excess: percent(wealth - ratio) })
    }
    return { status: 'ready', points: [daily[0], ...sampleByInterval(daily.slice(1), interval)] }
}

function calendarDays(start: string, end: string) {
    return (Date.parse(end) - Date.parse(start)) / 86_400_000
}

/** 在完整日序列寻找最深跌幅及低点之后首次恢复前高的日期；粒度仅影响绘图。 */
export function calculateDrawdown(days: FundNavPoint[], interval: TrendInterval): Omit<FundDrawdownResponse, 'fundCode'> {
    if (days.length < 2) return { status: 'empty', summary: null, points: [] }
    const series = compound(days)
    if (!series) return { status: 'incomplete', summary: null, points: [] }

    let peak = series[0]
    let worstPeak = peak
    let trough = peak
    let minimum = 0
    const daily: DrawdownPoint[] = []
    for (const point of series) {
        if (point.wealth >= peak.wealth * (1 - 1e-12)) peak = point
        const drop = point.wealth / peak.wealth - 1
        if (drop < minimum) {
            minimum = drop
            worstPeak = peak
            trough = point
        }
        daily.push({ date: point.date, drawdown: percent(drop) })
    }

    const recovery = minimum < 0
        ? series.find((point) => point.date > trough.date && point.wealth >= worstPeak.wealth * (1 - 1e-12))
        : null
    const summary = {
        maximum: percent(minimum),
        current: daily.at(-1)!.drawdown,
        peakDate: minimum < 0 ? worstPeak.date : null,
        troughDate: minimum < 0 ? trough.date : null,
        recoveryDate: recovery?.date ?? null,
        declineDays: minimum < 0 ? calendarDays(worstPeak.date, trough.date) : null,
        recoveryDays: recovery ? calendarDays(trough.date, recovery.date) : null
    }

    // 保留最大回撤的关键日期，否则在同一周内跌落又修复时图上会看不到这次回撤。
    const dates = new Set(sampleByInterval(daily, interval).map(({ date }) => date))
    dates.add(daily[0].date)
    dates.add(worstPeak.date)
    dates.add(trough.date)
    if (recovery) dates.add(recovery.date)
    return { status: 'ready', summary, points: daily.filter(({ date }) => dates.has(date)) }
}
