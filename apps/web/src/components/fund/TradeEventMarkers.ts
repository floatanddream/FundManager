import type { FundPerformanceQuery, TradeMarker, TrendInterval } from '@fundmanager/contracts'
import { formatDate, formatMoney, formatQuantity, unitPrice } from '../../lib/format'
import { firstDate, periodKey } from './FundEventMarkers'

interface TradeEventMarker {
    value: [number, number]    //横轴位置和纵轴数值(必填)

    trades: TradeMarker[]    //该周期内的交易明细(必填)

    label: string    //申购 B、赎回 S 或两者 BS(必填)
}

/** 按确认日期合并同周期申赎，部分周期只保留选定范围内的交易。 */
export function buildTradeEventMarkers(
    points: { date: string; value: number | null }[], trades: TradeMarker[], interval: TrendInterval, range?: FundPerformanceQuery
): TradeEventMarker[] {
    const lastDate = points.at(-1)?.date
    if (!lastDate) return []
    const start = range?.startDate ?? firstDate(range?.period, lastDate)
    const indexByKey = new Map(points.map((point, index) => [periodKey(point.date, interval), index]))
    const groups = new Map<number, TradeEventMarker>()
    for (const trade of trades) {
        if (trade.date < start || trade.date > lastDate) continue
        const index = indexByKey.get(periodKey(trade.date, interval))
        if (index === undefined) continue
        const price = points[index].value
        if (price === null) continue
        const marker: TradeEventMarker = groups.get(index) ?? { value: [index, price], trades: [], label: '' }
        marker.trades.push(trade)
        const label = trade.type === 'buy' ? 'B' : 'S'
        marker.label = marker.label && marker.label !== label ? 'BS' : label
        groups.set(index, marker)
    }
    return [...groups.values()]
}

/** 对比和净值图共用申赎配色，双向交易使用一个合并标记。 */
export function tradeSymbol({ value, label }: TradeEventMarker) {
    return {
        value, symbolSize: label === 'BS' ? 30 : 23,
        itemStyle: { color: label === 'B' ? '#df484a' : label === 'S' ? '#15926d' : '#7856ba', opacity: 1 },
        label: { show: true, formatter: label, color: '#fff', fontWeight: 700, fontSize: 11 },
    }
}

/** 展开后按原确认日列出成交净值与实际款项，不使用图表取点日期替代。 */
export function tradeDetails(marker: TradeEventMarker) {
    return marker.trades.flatMap((trade) => [
        `${formatDate(trade.date)} · ${trade.type === 'buy' ? '申购' : '赎回'} ${formatQuantity(trade.shares)} 份`,
        `净值 ${unitPrice.format(trade.nav)} · 手续费 ${formatMoney(trade.fee)}`,
        `${trade.type === 'buy' ? '实付' : '实收'} ${formatMoney(trade.cashAmount)}`,
    ])
}
