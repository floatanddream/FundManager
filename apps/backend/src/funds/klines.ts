import type { DailyBar, TrendInterval } from '@fundmanager/contracts'
import { getGroupKey } from '../ledger/profit-trend.js'

/** 输入为已筛选的升序日线，日期取最后一个交易日，量额分别判断缺失。 */
export function aggregateBars(rows: DailyBar[], interval: TrendInterval): DailyBar[] {
    if (interval === 'day') return rows
    const groups = new Map<string, DailyBar>()
    for (const row of rows) {
        const key = getGroupKey(row.date, interval)
        const bar = groups.get(key)
        if (!bar) {
            groups.set(key, { ...row })
            continue
        }
        bar.date = row.date
        bar.close = row.close
        bar.high = Math.max(bar.high, row.high)
        bar.low = Math.min(bar.low, row.low)
        bar.volumeLots = sum(bar.volumeLots, row.volumeLots, 100)
        bar.amount = sum(bar.amount, row.amount, 1000)
    }
    return [...groups.values()]
}

function sum(a: number | null, b: number | null, scale: number) {
    return a === null || b === null ? null : (Math.round(a * scale) + Math.round(b * scale)) / scale
}
