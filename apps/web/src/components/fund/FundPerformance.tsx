import { Alert } from '@/components/ui/alert'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { ChevronDown } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import type { FundPerformanceQuery, FundNavPoint, FundPeriod } from '@fundmanager/contracts'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState } from '@/components/EmptyState'
import { formatDate, formatProfit, profitClass, unitPrice } from '@/lib/format'
import { useFundPerformance } from '@/queries/ledger'
import type { LedgerSession } from '@/stores/session'
import { TrendControls } from './TrendControls'

const Chart = lazy(() => import('./ProfitTrendChart'))
const periods = ['1w', '1m', '3m', '6m', '1y', '3y', 'all', 'custom'] as const

/** 公开净值可早于建仓日期，累计净值缺失时不使用单位净值替代。 */
export function FundPerformance({ session, fundCode, period, onPeriodChange }: {
    session: LedgerSession

    fundCode: string

    period?: FundPeriod

    onPeriodChange?: (period: FundPeriod) => void
}) {
    const [selection, setSelection] = useState<FundPerformanceQuery>({ period: period ?? '1m', interval: 'day' })
    const query = period && period !== selection.period ? { period, interval: selection.interval } : selection
    const [metric, setMetric] = useState<'nav' | 'cumulativeNav'>('nav')
    const { data, error, isPending, refetch } = useFundPerformance(session, fundCode, query)
    const points = data?.points ?? []
    const latest = points.at(-1)
    const available = points.filter((point) => point[metric] !== null)
    const rate = data?.changePercent

    return (
        <Card className="panel-card detail-history-card">
            <CardHeader className="panel-header trend-header">
                <div>
                    <CardTitle>基金历史走势</CardTitle>
                    <p>{latest ? `截至 ${formatDate(latest.date)} · 基金公开净值` : '基金公开净值'}</p>
                </div>
                <div className="trend-summary">
                    <div><span>单位净值</span><strong>{latest ? unitPrice.format(latest.nav) : '--'}</strong></div>
                    <div>
                        <span>累计净值</span>
                        <strong>{latest?.cumulativeNav == null ? '--' : unitPrice.format(latest.cumulativeNav)}</strong>
                    </div>
                    {(!period || query.period === 'custom') && <div>
                        <span>区间涨跌幅</span>
                        <strong className={rate == null ? '' : profitClass(rate)}>{rate == null ? '--' : formatProfit(rate) + '%'}</strong>
                    </div>}
                </div>
                <TrendControls key={query.period} periods={periods} allLabel="成立以来" query={query} onChange={(next) => {
                    setSelection(next)
                    onPeriodChange?.(next.period)
                }} />
            </CardHeader>
            <CardContent>
                <ToggleGroup value={[metric]} size="sm" className="mb-3 bg-muted p-1" aria-label="净值类型"
                    onValueChange={([next]) => {
                        if (next === 'nav' || next === 'cumulativeNav') setMetric(next)
                    }}>
                    <ToggleGroupItem value="nav">单位净值</ToggleGroupItem>
                    <ToggleGroupItem value="cumulativeNav">累计净值</ToggleGroupItem>
                </ToggleGroup>
                {data?.source === 'local' && (
                    <Alert role="status" className="notice notice-estimate">采集器暂不可用，仅展示本地已保存的单位净值，历史可能不完整。</Alert>
                )}
                {error && <ErrorNotice message={error.message} onRetry={() => void refetch()} />}
                {isPending ? <div className="loading-state"><Spinner />正在读取基金历史净值…</div> : !data ? null : !available.length ? (
                    <EmptyState title={points.length ? '该区间暂无累计净值' : '所选区间没有净值记录'}
                        description="可切换净值类型或调整日期范围。" />
                ) : available.length === 1 ? (
                    <p className="py-6 text-center">{formatDate(available[0].date)} · {unitPrice.format(available[0][metric]!)}</p>
                ) : (
                    <Suspense fallback={<p>正在加载图表…</p>}>
                        <Chart points={points} interval={query.interval} metric={metric} />
                    </Suspense>
                )}
                {points.length > 0 && <NavTable key={JSON.stringify(query)} points={points} />}
            </CardContent>
        </Card>
    )
}

function NavTable({ points }: { points: FundNavPoint[] }) {
    const [count, setCount] = useState(10)
    return (
        <Collapsible className="mt-4">
            <CollapsibleTrigger render={<Button variant="ghost" size="sm" />}>
                查看历史净值 · {points.length} 个数据点
                <ChevronDown aria-hidden="true" className="in-aria-expanded:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>净值日期</TableHead>
                            <TableHead className="numeric-cell">单位净值</TableHead>
                            <TableHead className="numeric-cell">累计净值</TableHead>
                            <TableHead className="numeric-cell">当日涨跌幅</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {points.slice(-count).reverse().map((point) => (
                            <TableRow key={point.date}>
                                <TableCell>{formatDate(point.date)}</TableCell>
                                <TableCell className="numeric-cell">{unitPrice.format(point.nav)}</TableCell>
                                <TableCell className="numeric-cell">
                                    {point.cumulativeNav === null ? '--' : unitPrice.format(point.cumulativeNav)}
                                </TableCell>
                                <TableCell
                                    className={`numeric-cell ${point.changePercent === null ? '' : profitClass(point.changePercent)}`}
                                >
                                    {point.changePercent === null ? '--' : formatProfit(point.changePercent) + '%'}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
                {points.length > count && <Button variant="outline" onClick={() => setCount(count + 20)}>显示更早净值</Button>}
            </CollapsibleContent>
        </Collapsible>
    )
}
