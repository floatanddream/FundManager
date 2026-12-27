import { useState } from 'react'
import { ArrowUpRight, BellRing, ChevronDown, Wallet } from 'lucide-react'
import { navigate } from '@/app/routes'
import type { FundPerformanceQuery } from '@fundmanager/contracts'
import { openFundTag, openHeldFund } from '@/app/fund-search'
import { FundHistoryPanel } from './FundHistoryPanel'
import { FundMarketChart } from './FundMarketChart'
import { FundDisclosure } from './FundDisclosure'
import { FundDca } from './FundDca'
import { FundTradeDialog, type FundTradeActions } from './FundTradeDialog'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate, formatProfit, profitClass, unitPrice } from '@/lib/format'
import { useFundDetail, useFundReturns } from '@/queries/funds'
import type { LedgerSession } from '@/stores/session'
import { FundPeriodReturns } from './FundPeriodReturns'
import { FundProfile } from './FundProfile'

/** 展示基金公开资料、阶段表现、走势和当前账本持有状态。 */
export function FundDetailPage({ session, fundCode, ...actions }: FundTradeActions & { session: LedgerSession; fundCode: string }) {
    const [selection, setSelection] = useState<FundPerformanceQuery>({ period: '1y', interval: 'day' })
    const detail = useFundDetail(session, fundCode)
    const performance = useFundReturns(session, fundCode)
    const data = detail.data
    const isMoneyFund = data?.basic.fundType.includes('货币') ?? false
    const tags = data ? [
        ...data.tags.industries.map((tag) => ({ ...tag, kind: 'industries' as const })),
        ...data.tags.concepts.map((tag) => ({ ...tag, kind: 'concepts' as const })),
    ] : []

    if (detail.isPending) {
        return <div className="grid gap-4" role="status" aria-label="正在加载基金资料">
            <Skeleton className="h-56" /><Skeleton className="h-36" /><Skeleton className="h-[28rem]" />
        </div>
    }
    if (detail.error || !data) {
        return <ErrorNotice message={detail.error?.message ?? '没有找到这只基金'} onRetry={() => void detail.refetch()} />
    }

    return (
        <div className="grid min-w-0 gap-4">
            <Card className="gap-5 p-4 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">{data.basic.fundName}</h2>
                            <span className="font-mono text-sm text-muted-foreground">{fundCode}</span>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                            <Badge variant="secondary">{data.basic.fundType}</Badge>
                            {data.status?.riskLabel && <Badge variant="outline">{data.status.riskLabel}</Badge>}
                            {data.holding.isHeld && <Badge className="bg-emerald-500/15 text-emerald-400">已持有</Badge>}
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <FundTradeDialog type="buy" fund={data.basic} status={data.status} {...actions} />
                        {data.holding.isHeld && <FundTradeDialog type="sell" fund={data.basic} status={data.status} {...actions} />}
                        {!isMoneyFund && <FundDca key={fundCode} fundCode={fundCode} credential={session.credential} />}
                        <Button variant="outline" onClick={() => navigate({ page: 'alerts', fundCode })}>
                            <BellRing aria-hidden />预警设置
                        </Button>
                        {data.holding.isHeld && <Button variant="outline" onClick={() => openHeldFund(fundCode)}>
                            <Wallet aria-hidden />查看我的持仓
                        </Button>}
                    </div>
                </div>
                <div className="grid grid-cols-2 gap-4 border-t pt-4 sm:grid-cols-4">
                    <Metric label="单位净值" value={data.quote?.nav == null ? '--' : unitPrice.format(data.quote.nav)} />
                    <Metric label="日涨跌幅"
                        value={data.quote?.dailyChangePercent == null ? '--' : formatProfit(data.quote.dailyChangePercent) + '%'}
                        valueClass={data.quote?.dailyChangePercent == null ? '' : profitClass(data.quote.dailyChangePercent)} />
                    <Metric label="累计净值" value={data.quote?.cumulativeNav == null ? '--' : unitPrice.format(data.quote.cumulativeNav)} />
                    <Metric label="净值日期" value={data.quote?.navDate ? formatDate(data.quote.navDate) : '--'} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {tags.slice(0, 3).map((tag) => (
                        <Button key={tag.tagCode} variant="secondary" size="sm"
                            onClick={() => openFundTag(tag.kind, tag.tagCode)}>
                            {tag.tagName}<ArrowUpRight aria-hidden />
                        </Button>
                    ))}
                    {tags.length > 3 && <Collapsible>
                        <CollapsibleTrigger render={<Button variant="outline" size="sm" />}>
                            +{tags.length - 3}
                            <ChevronDown aria-hidden className="in-aria-expanded:rotate-180" />
                        </CollapsibleTrigger>
                        <CollapsibleContent className="flex basis-full flex-wrap gap-2 pt-2">
                            {tags.slice(3).map((tag) => <Button key={tag.tagCode} variant="secondary" size="sm"
                                    onClick={() => openFundTag(tag.kind, tag.tagCode)}>
                                    {tag.tagName}<ArrowUpRight aria-hidden />
                                </Button>)}
                        </CollapsibleContent>
                    </Collapsible>}
                </div>
            </Card>

            {isMoneyFund ? <p className="text-sm text-muted-foreground">货币基金暂不展示净值走势与阶段收益。</p> :
                <FundPeriodReturns data={performance.data} error={performance.error?.message}
                    pending={performance.isPending} onRetry={() => void performance.refetch()}
                    period={selection.period} onPeriodChange={(period) => setSelection({ period, interval: selection.interval })} />}

            {!isMoneyFund && <FundMarketChart session={session} fundCode={fundCode} isEtf={data.isEtf}
                selection={selection} onChange={setSelection} />}

            <FundDisclosure session={session} fundCode={fundCode} />

            <FundHistoryPanel session={session} fundCode={fundCode} isMoneyFund={isMoneyFund} />

            <FundProfile data={data} onRetry={() => void detail.refetch()} />
        </div>
    )
}

function Metric({ label, value, valueClass = '' }: { label: string; value: string; valueClass?: string }) {
    return <div className="min-w-0"><span className="text-xs text-muted-foreground">{label}</span>
        <strong className={`mt-1 block truncate text-lg tabular-nums ${valueClass}`}>{value}</strong></div>
}
