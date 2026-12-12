import { Popover } from '@base-ui/react/popover'
import { CircleHelp } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import type { ProfitTrendQuery, TrendPeriod } from '@fundmanager/contracts'
import type { LedgerSession } from '@/stores/session'
import { useProfitTrend } from '@/queries/ledger'
import { TrendControls } from './TrendControls'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/EmptyState'
import { formatDate, formatProfit, profitClass } from '@/lib/format'

const ProfitTrendChart = lazy(() => import('./ProfitTrendChart'))
const clock = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

const periods: Array<{ value: TrendPeriod; label: string }> = [
    { value: 'today', label: '今日' },
    { value: '1w', label: '近1周' },
    { value: '1m', label: '近1月' },
    { value: '3m', label: '近3月' },
    { value: '1y', label: '近1年' },
    { value: 'custom', label: '自定义' },
    { value: 'all', label: '持有以来' },
]

/** 个人区间只影响本图，切换基金时由详情页重置。 */
export function PositionProfitTrend({ session, fundCode, onSelectDate }: {
    session: LedgerSession

    fundCode: string

    onSelectDate: (date: string) => void
}) {
    const [query, setQuery] = useState<ProfitTrendQuery>({ period: 'all', interval: 'day' })
    const { data: trend, isPending: loading, error } = useProfitTrend(session, fundCode, query)
    const isEstimated = trend?.source === 'estimated'
    const estimatedUsesCumulative = isEstimated && trend.points.some((point) => point.dailyProfit === null)
    const latest = trend?.points.at(-1)
    const time = latest?.estimatedAt ? clock.format(new Date(latest.estimatedAt)) : null
    const sameReturn = query.period === 'all' && !isEstimated && trend?.totalProfit === trend?.periodProfit
    const periodName = periods.find((item) => item.value === query.period)?.label

    return (
        <Card className="panel-card detail-history-card">
            <CardHeader className="panel-header trend-header">
                <div className="trend-totals">
                    <div>
                        <div className="flex items-center gap-1">
                            <CardTitle>累计盈亏走势</CardTitle>
                            <Popover.Root>
                                <Popover.Trigger render={<Button size="icon-sm" variant="ghost" />}
                                    aria-label="查看累计盈亏计算说明" className="text-muted-foreground">
                                    <CircleHelp aria-hidden="true" />
                                </Popover.Trigger>
                                <Popover.Portal>
                                    <Popover.Positioner sideOffset={6} className="z-50">
                                        <Popover.Popup className="w-64 max-w-[88vw] rounded-lg border bg-popover p-4 text-sm shadow-lg">
                                            <Popover.Title className="mb-1 font-medium">累计盈亏</Popover.Title>
                                            <Popover.Description className="text-muted-foreground">
                                                持有盈亏与已实现盈亏之和，含分红。
                                                {isEstimated ? '盘中数据按估值计算。' : '按确认净值和已确认交易计算。'}
                                            </Popover.Description>
                                        </Popover.Popup>
                                    </Popover.Positioner>
                                </Popover.Portal>
                            </Popover.Root>
                        </div>
                        {isEstimated && <p>盘中估算收益，数据仅供参考</p>}
                    </div>
                    <div className="trend-summary">
                        <div>
                            <span>持有以来累计盈亏</span>
                            <ProfitAmount value={trend?.totalProfit} />
                        </div>
                        {!sameReturn && (
                            <div>
                                <span>{isEstimated ? '预估日收益' : `${periodName}收益`}</span>
                                <ProfitAmount value={trend?.periodProfit} />
                            </div>
                        )}
                    </div>
                </div>
                <TrendControls query={query} periods={periods.map((item) => item.value)} onChange={setQuery} allLabel="持有以来" />
            </CardHeader>
            <CardContent>
                {error ? <div className="notice notice-error mb-4">走势读取失败：{error.message}</div> : null}
                {trend?.status === 'pending' && query.period !== 'today' && trend.points.length > 0 ? (
                    <div className="notice notice-estimate mb-4">
                        历史净值尚未补齐，图表只展示当前已有数据。
                    </div>
                ) : null}
                {isEstimated ? (
                    <div className="notice notice-estimate mb-4">
                        {estimatedUsesCumulative
                            ? '盘中数据为预估值，缺少日收益基准，曲线暂按预估累计盈亏显示。'
                            : '盘中数据为预估值，持有以来累计盈亏仍以最近确认净值计算。'}
                        {time ? ` 最近估算时间 ${time}` : ''}
                    </div>
                ) : null}
                {loading && !trend ? (
                    <div className="loading-state"><span className="spinner" />正在读取盈亏走势…</div>
                ) : error && !trend ? null : trend?.isTradingDay === false && query.period === 'today' ? (
                    <EmptyState title="今日暂无交易数据" description="非交易日没有盘中估值走势。" />
                ) : trend?.source === 'unavailable' || !trend?.points.length ? (
                    <EmptyState
                        title={query.period === 'today' ? '暂无盘中估值' : query.period === 'custom' ? '所选日期暂无个人收益' : trend?.status === 'pending'
                            ? '历史净值正在补齐' : '暂无盈亏走势'}
                        description={query.period === 'today'
                            ? '采集到盘中估值后会在这里显示。'
                            : '有可用的确认净值后，走势会显示在这里。'}
                    />
                ) : latest && trend.points.length === 1 ? (
                    <div className="chart-single-point">
                        <div>
                            <span>{isEstimated ? estimatedUsesCumulative ? '预估累计盈亏' : '预估日收益' : '累计盈亏'}</span>
                            <ProfitAmount value={isEstimated ? latest.dailyProfit ?? latest.totalProfit : latest.totalProfit} />
                        </div>
                        {time ? <div><span>估算时间</span><strong>{time}</strong></div> : (
                            <Button variant="outline" onClick={() => onSelectDate(latest.date)}>
                                查看 {formatDate(latest.date)} 明细
                            </Button>
                        )}
                    </div>
                ) : (
                    <Suspense fallback={<div className="loading-state">正在加载图表…</div>}>
                        <ProfitTrendChart points={trend.points} interval={trend.interval} metric="money" onSelectDate={onSelectDate} />
                    </Suspense>
                )}
            </CardContent>
        </Card>
    )
}

function ProfitAmount({ value }: { value?: number | null }) {
    if (value == null) return <strong>--</strong>
    return <strong className={profitClass(value)}>{formatProfit(value)}</strong>
}
