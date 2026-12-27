import type { AlertFundSummary as FundSummary } from '@fundmanager/contracts'
import { ChevronDown, Clock3, RefreshCw, Wallet } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { formatDate, formatMoney, formatQuantity, percentage, profitClass, unitPrice } from '@/lib/format'
import { useRefreshAlertFund } from '@/queries/alerts'
import type { LedgerSession } from '@/stores/session'

const statusLabels: Record<FundSummary['estimateStatus'], string> = {
    available: '盘中估值',
    marketClosed: '休市',
    calendarUnavailable: '交易日历暂不可用',
    missingEstimate: '暂无盘中估值',
    staleEstimate: '估值已过期',
}

const refreshLabels = {
    updated: '估值已更新',
    unchanged: '报价时间未更新',
    missing: '数据源暂无估值',
    stale: '数据源返回的报价已过期',
    cached: '已复用最近一次查询结果',
    closed: '当前休市，显示最近记录',
}

// 估值来源使用 UTC 时间，按北京时间显示以便核对交易时段。
function formatEstimateTime(value: string) {
    const date = new Date(value)
    if (!Number.isFinite(date.getTime())) return value
    return new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).format(date)
}

/** 展示基金报价和可展开的个人持仓，手动刷新仅更新公共估值。 */
export function AlertFundSummary({ summary, session }: { summary: FundSummary; session: LedgerSession }) {
    const refresh = useRefreshAlertFund(session, summary.fundCode)
    const { estimate, confirmedNav, position, estimateStatus, previousNav } = summary
    const message = refresh.isError ? refresh.error.message
        : refresh.data ? refreshLabels[refresh.data.status] : null

    return (
        <Card className="min-w-0 gap-4 py-4 sm:py-5">
            <CardHeader className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5">
                <div className="min-w-0 flex-1 space-y-1.5">
                    <CardTitle className="break-words leading-snug">{summary.fundName}</CardTitle>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {summary.fundCode}
                        {summary.intradaySupported && <Badge variant="secondary">{statusLabels[estimateStatus]}</Badge>}
                    </div>
                </div>
                <Button variant="outline" size="sm" disabled={refresh.isPending || !summary.intradaySupported}
                    onClick={() => refresh.mutate()}>
                    <RefreshCw aria-hidden className={refresh.isPending ? 'animate-spin' : undefined} />
                    {refresh.isPending ? '正在更新' : '更新估值'}
                </Button>
            </CardHeader>
            <CardContent className="@container space-y-3 px-4 sm:px-5">
                <div className="grid grid-cols-2 gap-3 border-t pt-4 @lg:grid-cols-3">
                    <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                            {estimateStatus === 'available' ? '盘中估值' : '最近估值'}
                        </div>
                        <div className="text-xl font-semibold tabular-nums">{estimate ? unitPrice.format(estimate.nav) : '--'}</div>
                        {estimate && (
                            <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Clock3 aria-hidden size={13} />{formatEstimateTime(estimate.estimatedAt)}
                            </div>
                        )}
                    </div>
                    <div className="space-y-1">
                        <div className="text-sm text-muted-foreground">估算日涨跌幅</div>
                        <div className={'text-xl font-semibold tabular-nums ' + (summary.dailyChangePercent === null
                            ? '' : profitClass(summary.dailyChangePercent))}>
                            {summary.dailyChangePercent === null ? '--'
                                : (summary.dailyChangePercent > 0 ? '+' : '') + percentage.format(summary.dailyChangePercent) + '%'}
                        </div>
                        {previousNav && (
                            <div className="text-xs text-muted-foreground">
                                基准 {unitPrice.format(previousNav.nav)} · {formatDate(previousNav.navDate)}
                            </div>
                        )}
                    </div>
                    <div className="col-span-2 space-y-1 @lg:col-span-1">
                        <div className="text-sm text-muted-foreground">确认净值</div>
                        <div className="text-xl font-semibold tabular-nums">
                            {confirmedNav ? unitPrice.format(confirmedNav.nav) : '--'}
                        </div>
                        {confirmedNav && <div className="text-xs text-muted-foreground">{formatDate(confirmedNav.navDate)}</div>}
                    </div>
                </div>
                {!summary.intradaySupported && <p className="text-sm text-muted-foreground">该基金暂不支持盘中估值。</p>}
                {message && (
                    <p role="status" className={refresh.isError ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
                        {message}
                    </p>
                )}
                {position && (
                    <Collapsible>
                        <CollapsibleTrigger render={<Button variant="ghost" size="sm" className="-ml-2" />}>
                            <Wallet aria-hidden />持仓明细<ChevronDown aria-hidden />
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                            <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3 text-sm @lg:grid-cols-4">
                                {[
                                    ['持有份额', formatQuantity(position.shares)],
                                    ['确认市值', position.value === null ? '--' : formatMoney(position.value)],
                                    ['剩余成本', formatMoney(position.cost)],
                                    ['持有收益率', position.returnPercent === null ? '--' : percentage.format(position.returnPercent) + '%'],
                                ].map(([label, value]) => (
                                    <div key={label} className="space-y-1">
                                        <div className="text-muted-foreground">{label}</div>
                                        <div className="font-medium tabular-nums">{value}</div>
                                    </div>
                                ))}
                            </div>
                        </CollapsibleContent>
                    </Collapsible>
                )}
            </CardContent>
        </Card>
    )
}
