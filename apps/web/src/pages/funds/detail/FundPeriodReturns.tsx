import { CircleHelp } from 'lucide-react'
import type { FundPeriod, FundReturnsResponse, ReturnPeriod } from '@fundmanager/contracts'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { formatDate, formatProfit, profitClass } from '@/lib/format'

const periods: Array<{ key: ReturnPeriod; label: string }> = [
    { key: '1w', label: '近1周' },
    { key: '1m', label: '近1月' },
    { key: '3m', label: '近3月' },
    { key: '6m', label: '近6月' },
    { key: '1y', label: '近1年' },
    { key: '3y', label: '近3年' },
    { key: 'all', label: '成立以来' },
]

/** 展示各区间收益，并在选择区间时通知走势图切换。 */
export function FundPeriodReturns({
    data, error, pending, onRetry, period, onPeriodChange,
}: {
    data?: FundReturnsResponse
    error?: string
    pending: boolean
    onRetry: () => void
    period: FundPeriod
    onPeriodChange: (period: FundPeriod) => void
}) {
    return <Card className="gap-4 p-4 sm:p-6">
        <CardHeader className="flex-row items-center justify-between p-0">
            <CardTitle>阶段表现</CardTitle>
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <CircleHelp aria-hidden />按基金公开净值计算
            </span>
        </CardHeader>
        {error && <ErrorNotice message={error} onRetry={onRetry} />}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
            {periods.map(({ key, label }) => {
                const value = data?.source === 'collector' ? data.returns[key] : null
                return <Button key={key} variant="ghost" onClick={() => onPeriodChange(key)}
                    aria-pressed={period === key}
                    className={`h-auto flex-col items-start gap-1 rounded-lg border p-3 text-left ${
                        period === key ? 'border-primary bg-primary/5' : 'border-border'
                    }`}>
                    <span className="text-xs text-muted-foreground">{label}</span>
                    <strong className={`block text-lg tabular-nums ${
                        value == null ? 'text-muted-foreground' : profitClass(value)
                    }`}>
                        {pending ? '…' : value == null ? '--' : formatProfit(value) + '%'}
                    </strong>
                </Button>
            })}
        </div>
        {data?.asOf && <p className="text-xs text-muted-foreground">截至 {formatDate(data.asOf)}</p>}
        {data?.source === 'unavailable' && <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>暂时无法计算阶段表现</span>
            <Button variant="outline" size="sm" onClick={onRetry}>重试</Button>
        </div>}
    </Card>
}
