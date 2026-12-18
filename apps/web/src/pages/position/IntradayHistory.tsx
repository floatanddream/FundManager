import { Alert } from '@/components/ui/alert'
import { Spinner } from '@/components/ui/spinner'
import { lazy, Suspense, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { PositionIntradayEstimate } from '@fundmanager/contracts'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { DatePicker } from '@/components/ui/date-picker'
import { EmptyState } from '@/components/EmptyState'
import { beijingToday, formatMoney, formatProfit, profitClass, unitPrice } from '@/lib/format'
import { useIntradayHistory } from '@/queries/ledger'
import type { LedgerSession } from '@/stores/session'

const Chart = lazy(() => import('@/components/fund/ProfitTrendChart'))
const clock = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** 日期由服务端默认选择，手动回看时只展示该日实际采集的记录。 */
export function IntradayHistory({ session, fundCode, estimate }: {
    session: LedgerSession

    fundCode: string

    estimate?: PositionIntradayEstimate | null
}) {
    const [date, setDate] = useState<string>()
    const { data, error, isPending } = useIntradayHistory(session, fundCode, date)
    const latest = data?.points.at(-1)
    const today = beijingToday()
    const selected = date ?? data?.date ?? ''
    const current = estimate?.tradeDate === selected && estimate.estimatedAt === latest?.estimatedAt ? estimate : null

    return (
        <Card className="panel-card detail-history-card">
            <CardHeader className="panel-header">
                <div>
                    <CardTitle>盘中估值</CardTitle>
                    <p>{latest ? `截至北京时间 ${clock.format(new Date(latest.estimatedAt))} · 仅供参考` : '按北京时间回看已采集的估值'}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="icon" aria-label="上一个交易日" disabled={!data?.previousDate}
                        onClick={() => setDate(data?.previousDate ?? undefined)}><ChevronLeft /></Button>
                    <DatePicker label="盘中估值日期" max={today} value={selected} onChange={setDate} />
                    <Button variant="outline" size="icon" aria-label="下一个交易日" disabled={!data?.nextDate}
                        onClick={() => setDate(data?.nextDate ?? undefined)}><ChevronRight /></Button>
                    <Button variant="ghost" size="sm" onClick={() => setDate(undefined)}>最近交易日</Button>
                </div>
            </CardHeader>
            <CardContent>
                {error && <Alert variant="destructive" className="form-error">{error.message}</Alert>}
                {isPending && <div className="loading-state"><Spinner />正在查询盘中估值…</div>}
                {data && (
                    <div className="trend-summary mb-4">
                        {latest && (
                            <>
                                <div><span>末次估算净值</span><strong>{unitPrice.format(latest.nav)}</strong></div>
                                <div>
                                    <span>预估涨跌幅</span>
                                    <strong className={profitClass(latest.changePercent)}>{formatProfit(latest.changePercent)}%</strong>
                                </div>
                                <div>
                                    <span>预估日收益</span>
                                    <strong className={latest.dailyProfit === null ? '' : profitClass(latest.dailyProfit)}>
                                        {latest.dailyProfit === null ? '--' : formatProfit(latest.dailyProfit)}
                                    </strong>
                                </div>
                            </>
                        )}
                        <div>
                            <span>同日确认净值</span>
                            <strong>{data.confirmedNav === null ? '--' : unitPrice.format(data.confirmedNav)}</strong>
                        </div>
                        {current && (
                            <>
                                <div><span>预估市值</span><strong>{formatMoney(current.value)}</strong></div>
                                <div><span>预估持有盈亏</span><strong>{formatProfit(current.holdingProfit)}</strong></div>
                            </>
                        )}
                    </div>
                )}
                {data && !latest && <EmptyState title={data.isTradingDay === false ? '当日休市' : '当日未采集到盘中估值'}
                    description="仅能回看已保存的估算记录，选择其他交易日查看。" />}
                {latest && latest.dailyProfit === null && <p className="text-sm text-muted-foreground">当日无持仓或缺少收益基准。</p>}
                {data && data.points.length === 1 && <p className="text-sm text-muted-foreground">当日仅有一个估值点。</p>}
                {data && data.points.length > 1 && (
                    <Suspense fallback={<p>正在加载图表…</p>}>
                        <Chart points={data.points} interval="day" metric="changePercent" />
                    </Suspense>
                )}
            </CardContent>
        </Card>
    )
}
