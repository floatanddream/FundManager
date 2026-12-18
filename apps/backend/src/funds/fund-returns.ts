import type { FundNavPoint, ReturnPeriod } from '@fundmanager/contracts'
import { calculateFundPerformanceChange } from './performance.js'
import { getBeijingDate, isCalendarDate } from './trading-calendar.js'
import { getRangeStart } from '../ledger/profit-trend.js'

const periods: ReturnPeriod[] = ['1w', '1m', '3m', '6m', '1y', '3y', 'all']

/**
 * 按完整净值日序列计算区间收益，周期区间需要有明确的起始净值作比较。
 * @param points 按日期升序的有效净值历史
 * @param establishedOn 基金成立日期；缺失时成立以来收益无法计算
 * @param today 当前北京日期
 * @returns 最新有效净值日期及七个区间收益，资料不足的区间为 null
 */
export function calculateFundReturns(
    points: FundNavPoint[],
    establishedOn: string | null,
    today: string = getBeijingDate()
): { asOf: string | null; returns: Record<ReturnPeriod, number | null> } {
    const valid = points.filter((point) => isCalendarDate(point.date) && point.date <= today)
    const asOf = valid.at(-1)?.date ?? null
    const returns = Object.fromEntries(periods.map((period) => [
        period,
        calculatePeriodReturn(valid, period, establishedOn, asOf)
    ])) as Record<ReturnPeriod, number | null>
    return { asOf, returns }
}

// 使用区间首日前最近一个有效净值作基准，覆盖不完整或涨幅缺失时不生成估值。
function calculatePeriodReturn(
    points: FundNavPoint[],
    period: ReturnPeriod,
    establishedOn: string | null,
    asOf: string | null
): number | null {
    if (!asOf || points.length < 2) return null
    let baselineIndex: number
    if (period === 'all') {
        if (!establishedOn || !isCalendarDate(establishedOn)) return null
        baselineIndex = points.findLastIndex((point) => point.date <= establishedOn)
    } else {
        const start = getRangeStart(period, asOf)
        baselineIndex = points.findLastIndex((point) => point.date < start)
    }
    if (baselineIndex < 0 || baselineIndex === points.length - 1) return null
    return calculateFundPerformanceChange(points.slice(baselineIndex + 1))
}

