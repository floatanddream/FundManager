import type { AssetAnalysisIssue, AssetAnalysisPeriod, AssetAnalysisResponse } from '@fundmanager/contracts'
import { applyTradeToPositionBalance } from './calculations.js'
import { calculateProfitHistory } from './profit-history.js'
import { getRangeStart } from './profit-trend.js'
import type { Quote, Trade } from './types.js'

interface HoldingWindow {
    start: string;    //首次持有或重新建仓日(必填)

    end: string | null;    //清仓日，仍持有时为 null(必填)
}

interface FundHistory {
    code: string;    //当前持有基金代码(必填)

    trades: Trade[];    //该基金全部有效流水，按确认顺序排列(必填)

    quotes: Map<string, Quote>;    //截至当前北京日期的确认净值(必填)

    windows: HoldingWindow[];    //用于识别无需净值的空仓时段(必填)
}

// 在选择共同日期前确定持仓区间，避免缺少净值时把交易推迟到下一净值日。
function holdingWindows(trades: Trade[]): HoldingWindow[] {
    const windows: HoldingWindow[] = []
    let balance = { units: 0n, costCents: 0n, realizedCents: 0n }
    for (const trade of trades) {
        const previous = balance.units
        balance = applyTradeToPositionBalance(balance, trade)
        if (previous === 0n && balance.units > 0n) windows.push({ start: trade.date, end: null })
        if (previous > 0n && balance.units === 0n) windows[windows.length - 1].end = trade.date
    }
    return windows
}

// 当前这轮持仓必须在截止日已经建仓，不能回退到上次清仓前。
function commonEnd(funds: FundHistory[]): string | null {
    const opened = funds.map((fund) => fund.windows.at(-1)!.start).sort().at(-1)!
    return [...funds[0].quotes.keys()].findLast((date) =>
        date >= opened && funds.every((fund) => fund.quotes.has(date))) ?? null
}

// 仅用调度目标和实际发布的净值证明尾部延迟，不能把今天直接当成应公布日。
function delayedQuotes(funds: FundHistory[], target: string, tradingDay: (date: string) => boolean | null): AssetAnalysisIssue[] {
    const latest = funds.map((fund) => [...fund.quotes.keys()].at(-1)!)
    const expected = [target, ...latest].sort().at(-1)!
    const issues: AssetAnalysisIssue[] = []
    for (const [index, date] of latest.entries()) {
        if (date >= expected) continue
        let firstMissing = expected
        for (let time = Date.parse(date) + 86_400_000; time < Date.parse(expected); time += 86_400_000) {
            const day = new Date(time).toISOString().slice(0, 10)
            if (tradingDay(day) || funds.some((fund) => fund.quotes.has(day))) {
                firstMissing = day
                break
            }
        }
        issues.push({ reason: 'delayed_nav', fundCode: funds[index].code, date: firstMissing })
    }
    return issues
}

// 边界时已空仓的基金不参与期初估值，全部空仓时从区间内首次建仓算起。
function findBaseline(funds: FundHistory[], start: string, issues: AssetAnalysisIssue[]): string | null {
    const held = funds.filter((fund) => fund.windows.some((window) =>
        window.start < start && (!window.end || window.end >= start)))
    if (!held.length) {
        return funds.flatMap((fund) => fund.windows.map((window) => window.start))
            .filter((date) => date >= start).sort()[0] ?? null
    }

    const date = held.map((fund) => [...fund.quotes.keys()].findLast((day) => day < start) ?? '').sort().at(-1)!
    for (const fund of held) {
        const opened = fund.windows.findLast((window) => window.start < start)!.start
        if (date < opened || !fund.quotes.has(date)) {
            issues.push({ reason: 'missing_baseline', fundCode: fund.code, date: date || null })
        }
    }
    return issues.some((issue) => issue.reason === 'missing_baseline') ? null : date
}

// 清仓当天仍需确认净值，休市期间不推算价格。每种原因只记录首个缺口。
function checkHistory(
    fund: FundHistory, baseline: string, end: string, tradingDay: (date: string) => boolean | null
): AssetAnalysisIssue[] {
    const issues = new Map<AssetAnalysisIssue['reason'], AssetAnalysisIssue>()
    const trades = new Set(fund.trades.map((trade) => trade.date))
    for (const window of fund.windows) {
        if (window.end && window.end <= baseline) continue
        const from = window.start > baseline ? window.start : baseline
        const through = window.end && window.end < end ? window.end : end
        for (let time = Date.parse(from), last = Date.parse(through); time <= last; time += 86_400_000) {
            const date = new Date(time).toISOString().slice(0, 10)
            if (fund.quotes.has(date)) continue
            const required = trades.has(date) || tradingDay(date)
            if (required === false) continue
            const reason = required === null ? 'calendar_unavailable' : 'missing_nav'
            if (!issues.has(reason)) issues.set(reason, { reason, fundCode: fund.code, date })
        }
    }
    return [...issues.values()]
}

// 按日汇总市值变动与账本盈亏，未报价的已知休市日保留前次市值。
function compoundReturns(funds: FundHistory[], baseline: string, end: string) {
    const days = new Map<string, { change: bigint; profit: bigint }>()
    for (const fund of funds) {
        const quotes = [...fund.quotes.values()].filter((quote) => quote.navDate >= baseline && quote.navDate <= end)
        // 缺口已由持仓区间和交易日历核对，期初行只提供市值，不采用跨期盈亏。
        const heldAtBaseline = fund.windows.some((window) => window.start <= baseline && (!window.end || window.end > baseline))
        const trades = heldAtBaseline ? fund.trades : fund.trades.filter((trade) => trade.date > baseline)
        const rows = calculateProfitHistory(trades, quotes, () => false)
        let previous = 0n
        for (const row of rows) {
            const current = BigInt(Math.round(row.value * 100))
            const day = days.get(row.date) ?? { change: 0n, profit: 0n }
            day.change += current - previous
            if (row.date !== baseline && row.dailyProfit !== null) day.profit += BigInt(Math.round(row.dailyProfit * 100))
            days.set(row.date, day)
            previous = current
        }
    }

    let value = 0n
    let unit = 1
    let peak = 1
    let drawdown = 0
    for (const date of [...days.keys()].sort()) {
        const day = days.get(date)!
        if (value > 0n) {
            unit *= 1 + Number(day.profit) / Number(value)
            peak = Math.max(peak, unit)
            drawdown = Math.min(drawdown, unit / peak - 1)
        }
        value += day.change
    }
    return { returnPercent: Math.round((unit - 1) * 10_000) / 100 || 0, maxDrawdown: Math.round(drawdown * 10_000) / 100 || 0 }
}

/**
 * 使用当前持仓基金的有效历史交易和确认净值计算时间加权收益。
 *
 * @param trades 当前持有基金的完整有效交易，按确认顺序排列
 * @param history 按基金索引、日期升序的确认净值
 * @param period 查询周期
 * @param today 北京日期
 * @param target 最近应公布净值日，尚未调度时为空
 * @param tradingDay 交易日历，未知时返回 null
 * @returns 区间指标及数据缺口说明
 */
export function calculateAssetAnalysis(
    trades: Trade[], history: Map<string, Quote[]>, period: AssetAnalysisPeriod, today: string,
    target: string, tradingDay: (date: string) => boolean | null
): AssetAnalysisResponse {
    const groups = Map.groupBy(trades, (trade) => trade.fundCode)
    const funds = Array.from(groups, ([code, list]) => ({
        code,
        trades: list,
        windows: holdingWindows(list),
        quotes: new Map((history.get(code) ?? []).filter((quote) => quote.navDate <= today).map((quote) => [quote.navDate, quote]))
    }))
    const issues: AssetAnalysisIssue[] = []
    const base = { period, fundCount: funds.length, issues }
    const unavailable = { ...base, returnPercent: null, maxDrawdown: null }
    if (!funds.length) return { ...unavailable, status: 'empty', baselineDate: null, endDate: null }

    const endDate = commonEnd(funds)
    if (!endDate) {
        for (const fund of funds) {
            const opened = fund.windows.at(-1)!.start
            if (![...fund.quotes.keys()].some((date) => date >= opened)) {
                issues.push({ reason: 'no_common_date', fundCode: fund.code, date: opened })
            }
        }
        if (!issues.length) issues.push({ reason: 'no_common_date', fundCode: null, date: null })
        return { ...unavailable, status: 'incomplete', baselineDate: null, endDate: null }
    }
    issues.push(...delayedQuotes(funds, target, tradingDay))

    const baselineDate = findBaseline(funds, getRangeStart(period, endDate), issues)
    if (baselineDate) {
        for (const fund of funds) issues.push(...checkHistory(fund, baselineDate, endDate, tradingDay))
        if (baselineDate === endDate) issues.push({ reason: 'insufficient_history', fundCode: null, date: null })
    }
    if (!baselineDate || issues.some((issue) => issue.reason !== 'delayed_nav')) {
        return { ...unavailable, status: 'incomplete', baselineDate, endDate }
    }
    return { ...base, status: 'ready', baselineDate, endDate, ...compoundReturns(funds, baselineDate, endDate) }
}
