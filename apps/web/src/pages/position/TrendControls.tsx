import { beijingToday } from '@/lib/format'
import { useState } from 'react'
import type { FundPeriod, TrendPeriod, TrendInterval } from '@fundmanager/contracts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'

const intervals = { day: '日', week: '周', month: '月', year: '年' } as const
const labels = {
    today: '今日', '1w': '近1周', '1m': '近1月', '3m': '近3月', '6m': '近6月', '1y': '近1年', '3y': '近3年', all: '全部', custom: '自定义',
}
type Range<P> = {
    period: P;    //当前查询区间(必填)

    interval: TrendInterval;    //取点周期(必填)

    startDate?: string;    //自选起始日(非必填)

    endDate?: string;    //自选结束日(非必填)
}

/** 自定义范围仅在用户应用完整日期后发起查询，切换粒度保留原区间。 */
export function TrendControls<P extends TrendPeriod | FundPeriod>({ query, periods, onChange, allLabel }: {
    query: Range<P>

    periods: readonly P[]

    onChange: (query: Range<P>) => void

    allLabel: string
}) {
    const [editing, setEditing] = useState(false)
    const today = beijingToday()
    const [start, setStart] = useState(query.startDate ?? '')
    const [end, setEnd] = useState(query.endDate ?? today)
    const invalid = !start || !end || start > end || end > today

    return (
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <NativeSelect
                aria-label="走势范围"
                value={editing ? 'custom' : query.period}
                onChange={(event) => {
                    const period = periods.find((item) => item === event.target.value)
                    if (!period) return
                    setEditing(period === 'custom')
                    if (period !== 'custom') onChange({ period, interval: query.interval })
                }}
            >
                {periods.map((period) => (
                    <option key={period} value={period}>
                        {period === 'all' ? allLabel : labels[period]}
                    </option>
                ))}
            </NativeSelect>
            {query.period !== 'today' && (
                <div className="period-options" role="group" aria-label="数据粒度">
                    {(Object.keys(intervals) as TrendInterval[]).map((interval) => (
                        <Button key={interval} size="sm" variant="ghost" aria-pressed={query.interval === interval}
                            onClick={() => onChange({ ...query, interval })}>
                            {intervals[interval]}
                        </Button>
                    ))}
                </div>
            )}
            {(editing || query.period === 'custom') && (
                <form className="flex w-full flex-wrap items-center gap-2" onSubmit={(event) => {
                    event.preventDefault()
                    const period = periods.find((item) => item === 'custom')
                    if (period && !invalid) {
                        onChange({ period, interval: query.interval, startDate: start, endDate: end })
                        setEditing(false)
                    }
                }}>
                    <Input className="w-auto" type="date" aria-label="起始日" value={start} max={today}
                        onChange={(event) => setStart(event.target.value)} required />
                    <span>至</span>
                    <Input className="w-auto" type="date" aria-label="结束日" value={end} min={start} max={today}
                        onChange={(event) => setEnd(event.target.value)} required />
                    <Button size="sm" type="submit" disabled={invalid}>应用日期</Button>
                    {start && end && invalid && <span className="text-sm text-destructive">起始日不能晚于结束日，且不能超过今天</span>}
                </form>
            )}
        </div>
    )
}
