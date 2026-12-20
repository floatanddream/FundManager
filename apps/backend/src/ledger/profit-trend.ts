import type {
    FundPerformanceQuery,
    FundPeriod,
    TrendInterval,
    TrendPeriod,
    ProfitHistoryRow,
    ProfitTrendQuery,
    ProfitTrendResponse,
    ProfitTrendPoint
} from '@fundmanager/contracts'

/**
 * 按日期范围和粒度汇总基金累计盈亏走势。
 *
 * @param fundCode 基金代码
 * @param rows 完整的历史收益，按日期升序
 * @param query 选择的日期范围和展示粒度
 * @param today 北京时间当前日期
 * @returns 保留原累计盈亏数值的走势图数据
 */
export function calculateHistoricalTrend(
    fundCode: string,
    rows: ProfitHistoryRow[],
    query: ProfitTrendQuery,
    today: string
): ProfitTrendResponse {
    const range = resolveTrendRange(query, today)
    if (!range) throw new RangeError('自定义收益日期范围无效')
    const { start: rangeStart, end } = range
    const beforeRange = rows.findLast((row) => row.date < rangeStart)
    const selected = rows.filter((row) => row.date >= rangeStart && row.date <= end)
    const grouped = sampleByInterval(selected, query.interval).map(toPoint)
    const hasRangeBaseline = query.period === 'all' || selected[0]?.dailyProfit !== null
    const last = selected.at(-1)
    const rangeProfit = last && hasRangeBaseline
        ? roundMoney(last.totalProfit - (beforeRange?.totalProfit ?? 0))
        : null

    return {
        fundCode,
        ...query,
        status: selected.length > 0 && selected.every((row) => row.dailyProfit !== null) ? 'ready' : 'pending',
        source: selected.length > 0 ? 'confirmed' : 'unavailable',
        isTradingDay: null,
        totalProfit: rows.findLast((row) => row.date <= today)?.totalProfit ?? null,
        periodProfit: rangeProfit,
        points: grouped
    }
}

/**
 * 校验自定义首尾日期，预设区间统一以当前北京日期为终点。
 *
 * @param query 已通过路由日期格式校验的参数
 * @param today 当前北京日期
 * @returns 包含首尾的区间，日期缺失、倒置或晚于今天时返回空值
 */
export function resolveTrendRange(query: ProfitTrendQuery | FundPerformanceQuery, today: string) {
    if (query.period !== 'custom') return { start: getRangeStart(query.period, today), end: today }
    const { startDate: start, endDate: end } = query
    return start && end && start <= end && end <= today ? { start, end } : null
}

/** 预设月数向前回退到对应日的次日，月份较短时先对齐该月末。 */
export function getRangeStart(period: TrendPeriod | FundPeriod, today: string): string {
    if (period === 'today') return today
    if (period === 'all' || period === 'custom') return ''

    const end = new Date(`${today}T00:00:00.000Z`)
    if (period === '1w') {
        end.setUTCDate(end.getUTCDate() - 6)
        return end.toISOString().slice(0, 10)
    }
    const months = { '1m': 1, '3m': 3, '6m': 6, '1y': 12, '3y': 36 }[period]
    const dayOfMonth = end.getUTCDate()
    end.setUTCMonth(end.getUTCMonth() - months, 1)
    const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate()
    end.setUTCDate(Math.min(dayOfMonth, lastDay) + 1)
    return end.toISOString().slice(0, 10)
}

/** 输入按日期升序，各自然周、月、年保留最后一个实际净值点，日收益对应点的日期。 */
export function sampleByInterval<T extends { date: string }>(rows: T[], interval: TrendInterval): T[] {
    if (interval === 'day') return rows

    const groups = new Map<string, T>()
    for (const row of rows) {
        const key = getGroupKey(row.date, interval)
        groups.set(key, row)
    }

    return [...groups.values()]
}

/** 净值取点与成交日线聚合共用自然周期，周区间以周一作为起点。 */
export function getGroupKey(date: string, interval: Exclude<ProfitTrendQuery['interval'], 'day'>): string {
    if (interval === 'month') return date.slice(0, 7)
    if (interval === 'year') return date.slice(0, 4)

    const monday = new Date(`${date}T00:00:00.000Z`)
    const weekday = monday.getUTCDay()
    monday.setUTCDate(monday.getUTCDate() - ((weekday + 6) % 7))
    return monday.toISOString().slice(0, 10)
}

// 保留图表点需要的字段。
function toPoint(row: ProfitHistoryRow): ProfitTrendPoint {
    return {
        date: row.date,
        nav: row.nav,
        shares: row.shares,
        value: row.value,
        totalProfit: row.totalProfit,
        dailyProfit: row.dailyProfit
    }
}

// 金额只保留分，避免汇总时累积浮点误差。
function roundMoney(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100
}
