import { lazy, Suspense, useState } from 'react'
import { ArrowLeftRight, CalendarClock, Combine } from 'lucide-react'
import type { FundComparisonResponse } from '@fundmanager/contracts'
import { useFundComparison, useFundDrawdown, useFundIndices } from '@/queries/fund-analysis'
import { useFundTradeMarkers } from '@/queries/trade-markers'
import { TrendControls } from '@/components/fund/TrendControls'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/EmptyState'
import { ErrorNotice } from '@/components/ErrorNotice'
import { fundPeriods } from '@/lib/fund-periods'
import { formatDate, formatProfit, profitClass } from '@/lib/format'
import type { ChartProps } from './FundMarketChart'

const AnalysisChart = lazy(() => import('@/components/fund/FundAnalysisChart'))
const loading = <Skeleton className="h-80 w-full" role="status" aria-label="正在加载业绩分析" />

function AnalysisNotice({ status, retry }: { status: FundComparisonResponse['status']; retry: () => void }) {
    if (status === 'unavailable') return <ErrorNotice message="暂时无法取得完整行情" onRetry={retry} />
    if (status === 'incomplete') return <EmptyState title="部分净值日缺少涨跌幅" description="请缩短时间范围后重试。" />
    if (status === 'unsupported') return <EmptyState title="暂不支持此类基金" description="货币基金不适用单位净值收益分析。" />
    if (status === 'empty') return <EmptyState title="区间内可用数据不足" description="请扩大时间范围或选择其他参考指数。" />
    if (status === 'stale') return <p className="text-xs text-muted-foreground" role="status">指数更新失败，正在使用已保存的行情。</p>
    return null
}

function Metric({ label, value, color, unit = '%' }: { label: string; value: number; color?: string; unit?: string }) {
    return <div className="grid gap-1">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {color && <span className="size-2 rounded-full" style={{ backgroundColor: color }} />}{label}
        </span>
        <span className={`text-base font-semibold tabular-nums sm:text-xl ${profitClass(value)}`}>
            {formatProfit(value)}<span className="text-xs">{unit}</span>
        </span>
    </div>
}

/** 参考指数由用户选择，和基金档案披露的合同基准分开展示。 */
export function ComparisonPanel({ session, fundCode, selection, onChange }: ChartProps) {
    const [indexCode, setIndexCode] = useState('000300')
    const [showTrades, setShowTrades] = useState(true)
    const indices = useFundIndices(session)
    const trades = useFundTradeMarkers(session, fundCode)
    const { data, isPending, error, refetch } = useFundComparison(session, fundCode, { ...selection, indexCode })
    const options = Object.fromEntries((indices.data?.items ?? []).map(({ code, name }) => [code, name]))
    const indexName = options[indexCode] ?? indexCode
    const last = data?.points.at(-1)
    return <Card className="panel-card detail-history-card min-w-0">
        <CardHeader className="panel-header trend-header">
            <div>
                <CardTitle>收益对比</CardTitle>
                {last && data && <p>{formatDate(data.points[0].date)} 至 {formatDate(last.date)} · 共同区间</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                {!!trades.data?.length && <Button variant={showTrades ? 'secondary' : 'outline'} size="sm"
                    aria-pressed={showTrades} onClick={() => setShowTrades(!showTrades)}>
                    <ArrowLeftRight aria-hidden />我的交易
                </Button>}
                <Select items={options} value={indexCode} onValueChange={(code) => { if (code) setIndexCode(code) }}>
                    <SelectTrigger className="w-40" aria-label="参考指数" disabled={!indices.data}>
                        <Combine aria-hidden /><SelectValue />
                    </SelectTrigger>
                    <SelectContent>{indices.data?.items.map(({ code, name }) =>
                        <SelectItem key={code} value={code}>{name}</SelectItem>)}</SelectContent>
                </Select>
            </div>
            <TrendControls key={selection.period} query={selection} periods={fundPeriods} allLabel="成立以来" onChange={onChange} />
        </CardHeader>
        <CardContent className="grid min-w-0 gap-4">
            {indices.error && <ErrorNotice message="参考指数目录加载失败" onRetry={() => void indices.refetch()} />}
            {trades.error && <ErrorNotice message="交易标记读取失败" onRetry={() => void trades.refetch()} />}
            {error && <ErrorNotice message={error.message} onRetry={() => void refetch()} />}
            {isPending && loading}
            {data && <AnalysisNotice status={data.status} retry={() => void refetch()} />}
            {data && last && <>
                <div className="grid grid-cols-3 gap-2">
                    <Metric label="本基金" value={last.fundReturn} color="#438cdd" />
                    <Metric label={indexName} value={last.indexReturn} color="#d69a35" />
                    <Metric label="超额收益" value={last.excess} unit=" 个百分点" />
                </div>
                <Suspense fallback={loading}>
                    <AnalysisChart data={data} indexName={indexName} interval={selection.interval}
                        trades={showTrades ? trades.data : undefined} />
                </Suspense>
                <p className="text-xs text-muted-foreground">基金按日涨跌幅复算，已含分红与折算影响。参考指数由你选择。</p>
            </>}
        </CardContent>
    </Card>
}

/** 回撤与修复基于同一区间的日收益，日期以净值日为准。 */
export function DrawdownPanel({ session, fundCode, selection, onChange }: ChartProps) {
    const { data, isPending, error, refetch } = useFundDrawdown(session, fundCode, selection)
    const stats = data?.summary
    const last = data?.points.at(-1)
    return <Card className="panel-card detail-history-card min-w-0">
        <CardHeader className="panel-header trend-header">
            <div>
                <CardTitle>回撤分析</CardTitle>
                {last && data && <p>{formatDate(data.points[0].date)} 至 {formatDate(last.date)} · 按日计算</p>}
            </div>
            <TrendControls key={selection.period} query={selection} periods={fundPeriods} allLabel="成立以来" onChange={onChange} />
        </CardHeader>
        <CardContent className="grid min-w-0 gap-4">
            {error && <ErrorNotice message={error.message} onRetry={() => void refetch()} />}
            {isPending && loading}
            {data && <AnalysisNotice status={data.status} retry={() => void refetch()} />}
            {stats && data && <>
                <div className="flex flex-wrap items-center gap-x-10 gap-y-3">
                    <Metric label="最大回撤" value={stats.maximum} />
                    <Metric label="期末回撤" value={stats.current} />
                    <span className="flex items-center gap-2 text-sm">
                        <CalendarClock aria-hidden className="size-4 text-muted-foreground" />
                        {!stats.troughDate ? '区间内无回撤' : stats.recoveryDate ? `低点后 ${stats.recoveryDays} 天修复` : '截至期末尚未修复'}
                    </span>
                </div>
                <Suspense fallback={loading}><AnalysisChart data={data} interval={selection.interval} /></Suspense>
                {stats.peakDate && stats.troughDate && <dl className="grid grid-cols-3 gap-2 border-t pt-4 text-xs tabular-nums sm:text-sm">
                    <div><dt className="text-muted-foreground">前期高点</dt><dd>{formatDate(stats.peakDate)}</dd></div>
                    <div><dt className="text-muted-foreground">低点 · 下跌 {stats.declineDays} 天</dt>
                        <dd>{formatDate(stats.troughDate)}</dd>
                    </div>
                    <div><dt className="text-muted-foreground">恢复前高</dt>
                        <dd>{stats.recoveryDate ? formatDate(stats.recoveryDate) : '尚未修复'}</dd>
                    </div>
                </dl>}
            </>}
        </CardContent>
    </Card>
}
