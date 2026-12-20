import { Alert } from '@/components/ui/alert'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { ChevronDown, Flag, ArrowLeftRight } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import type { FundPerformanceQuery, FundNavPoint } from '@fundmanager/contracts'
import { fundPeriods } from '@/lib/fund-periods'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState } from '@/components/EmptyState'
import { formatDate, formatProfit, profitClass, unitPrice } from '@/lib/format'
import { useFundPerformance } from '@/queries/ledger'
import { useFundEvents } from '@/queries/fund-history'
import { useFundTradeMarkers } from '@/queries/trade-markers'
import type { LedgerSession } from '@/stores/session'
import { TrendControls } from './TrendControls'

const Chart = lazy(() => import('./ProfitTrendChart'))

/** 公开净值可早于建仓日期，累计净值缺失时不使用单位净值替代。 */
export function FundPerformance({ session, fundCode, selection, onChange }: {
    session: LedgerSession

    fundCode: string

    selection?: FundPerformanceQuery

    onChange?: (query: FundPerformanceQuery) => void
}) {
    const [localQuery, setLocalQuery] = useState<FundPerformanceQuery>({ period: '1m', interval: 'day' })
    const query = selection ?? localQuery
    const [showEvents, setShowEvents] = useState(true)
    const [showTrades, setShowTrades] = useState(true)
    const events = useFundEvents(session, fundCode, !!selection && showEvents)
    const trades = useFundTradeMarkers(session, fundCode, !!selection)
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
                    {(!selection || query.period === 'custom') && <div>
                        <span>区间涨跌幅</span>
                        <strong className={rate == null ? '' : profitClass(rate)}>{rate == null ? '--' : formatProfit(rate) + '%'}</strong>
                    </div>}
                </div>
                <TrendControls key={query.period} periods={fundPeriods} allLabel="成立以来"
                    query={query} onChange={onChange ?? setLocalQuery} />
            </CardHeader>
            <CardContent>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <ToggleGroup value={[metric]} size="sm" className="bg-muted p-1" aria-label="净值类型"
                        onValueChange={([next]) => {
                            if (next === 'nav' || next === 'cumulativeNav') setMetric(next)
                        }}>
                        <ToggleGroupItem value="nav">单位净值</ToggleGroupItem>
                        <ToggleGroupItem value="cumulativeNav">累计净值</ToggleGroupItem>
                    </ToggleGroup>
                    {selection && events.data?.status !== 'empty' && (
                        <Button size="sm" variant="ghost" aria-pressed={showEvents} onClick={() => setShowEvents(!showEvents)}
                            className="text-muted-foreground aria-pressed:bg-primary/10 aria-pressed:text-primary">
                            <Flag aria-hidden />分红与折算
                        </Button>
                    )}
                    {selection && !!trades.data?.length && (
                        <Button size="sm" variant={showTrades ? 'secondary' : 'ghost'} aria-pressed={showTrades}
                            onClick={() => setShowTrades(!showTrades)}>
                            <ArrowLeftRight aria-hidden />我的交易
                        </Button>
                    )}
                </div>
                {selection && trades.error && <ErrorNotice message="交易标记读取失败" onRetry={() => void trades.refetch()} />}
                {selection && showEvents && (events.error || events.data?.status === 'unavailable') &&
                    <ErrorNotice message="暂时无法加载分红与折算标记" onRetry={() => void events.refetch()} />}
                {selection && showEvents && events.data?.status === 'stale' &&
                    <p className="text-xs text-muted-foreground" role="status">公告更新失败，标记来自上次保存的记录。</p>}
                {data?.source === 'local' && (
                    <Alert role="status" className="notice notice-estimate">采集器暂不可用，仅展示本地已保存的单位净值，历史可能不完整。</Alert>
                )}
                {error && <ErrorNotice message={error.message} onRetry={() => void refetch()} />}
                {isPending ? <div className="loading-state"><Spinner />正在读取基金历史净值…</div> : !data ? null : !available.length ? (
                    <EmptyState title={points.length ? '该区间暂无累计净值' : '所选区间没有净值记录'}
                        description="可切换净值类型或调整日期范围。" />
                ) : available.length === 1 && !selection ? (
                    <p className="py-6 text-center">{formatDate(available[0].date)} · {unitPrice.format(available[0][metric]!)}</p>
                ) : (
                    <Suspense fallback={<p>正在加载图表…</p>}>
                        <Chart points={points} interval={query.interval} metric={metric}
                            events={selection && showEvents ? events.data : undefined} eventRange={query}
                            trades={selection && showTrades ? trades.data : undefined} />
                    </Suspense>
                )}
                {!selection && points.length > 0 && <NavTable key={JSON.stringify(query)} points={points} />}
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
