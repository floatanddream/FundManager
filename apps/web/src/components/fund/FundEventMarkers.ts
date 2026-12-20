import type { FundEventsResponse, FundPerformanceQuery, FundPeriod, TrendInterval } from '@fundmanager/contracts'
import { beijingToday } from '../../lib/format'

interface ChartPoint {
    date: string    //净值日期(必填)

    value: number | null    //当前指标值(必填，可为空)
}

interface FundEventMarker {
    value: [number, number]    //横轴索引和净值(必填)

    label: string    //同一周期的标记文字(必填)

    details: string[]    //按真实事件日期说明(必填)
}

/** 将公开分红和折算合并到对应自然周期的净值点，只标记已发生事件。 */
export function buildFundEventMarkers(
    points: ChartPoint[],
    events: FundEventsResponse | undefined,
    interval: TrendInterval,
    range?: Partial<FundPerformanceQuery>
): FundEventMarker[] {
    if (!events || !points.length) return []
    const today = beijingToday()
    const lastDate = points[points.length - 1].date
    const start = range?.startDate ?? firstDate(range?.period, lastDate)
    const indexByPeriod = new Map(points.map((point, index) => [periodKey(point.date, interval), index]))
    const markers = new Map<number, FundEventMarker>()

    function add(date: string, kind: string, detail: string) {
        if (date > today || date > lastDate || date < start || (range?.endDate && date > range.endDate)) return
        const index = indexByPeriod.get(periodKey(date, interval))
        const point = index === undefined ? undefined : points[index]
        if (index === undefined || point?.value === null || point?.value === undefined) return
        const marker: FundEventMarker = markers.get(index) ?? { value: [index, point.value], label: '', details: [] }
        if (!marker.label.includes(kind)) marker.label += kind
        marker.details.push(detail)
        markers.set(index, marker)
    }

    for (const dividend of events.dividends) {
        add(dividend.exDate, '分', `分红（${dividend.exDate}）${dividend.cashPerShare} 元/份，登记日 ${dividend.recordDate}`)
    }
    for (const split of events.splits) add(split.date, '折', `份额折算（${split.date}）${split.kind}，比例 ${split.ratio}`)
    return [...markers.values()].sort((a, b) => a.value[0] - b.value[0])
}

/** 首个周期可能只有部分日期，按走势接口的截止日排除区间之前的事件。 */
export function firstDate(period: FundPeriod | undefined, lastDate: string) {
    if (!period || period === 'all' || period === 'custom') return ''
    const cursor = new Date(lastDate)
    if (period === '1w') cursor.setUTCDate(cursor.getUTCDate() - 6)
    else {
        const months = { '1m': 1, '3m': 3, '6m': 6, '1y': 12, '3y': 36 }[period]
        const day = cursor.getUTCDate()
        cursor.setUTCMonth(cursor.getUTCMonth() - months + 1, 0)
        cursor.setUTCDate(Math.min(day, cursor.getUTCDate()) + 1)
    }
    return cursor.toISOString().slice(0, 10)
}

/** 周一作为自然周起点，让交易和公告映射到相同的周期末点。 */
export function periodKey(date: string, interval: TrendInterval): string {
    if (interval === 'year') return date.slice(0, 4)
    if (interval === 'month') return date.slice(0, 7)
    if (interval === 'week') {
        const monday = new Date(`${date}T00:00:00.000Z`)
        monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7))
        return monday.toISOString().slice(0, 10)
    }
    return date
}
