import { ChartPie, Factory, ListOrdered } from 'lucide-react'
import type { FundDisclosureResponse } from '@fundmanager/contracts'
import { EmptyState } from '@/components/EmptyState'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Card, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useFundDisclosure } from '@/queries/fund-disclosure'
import type { LedgerSession } from '@/stores/session'
import { AllocationPanel } from './AllocationPanel'
import { IndustryPanel } from './IndustryPanel'
import { TopHoldingsPanel } from './TopHoldingsPanel'

/** 展示基金披露的持仓。刷新期间保留可用报告，切换标签时保留各自的报告期。 */
export function FundDisclosure({ session, fundCode }: { session: LedgerSession; fundCode: string }) {
    const query = useFundDisclosure(session, fundCode)
    const { data } = query
    const loading = query.isPending || data?.refreshing
    return (
        <Card className="min-w-0 gap-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>基金持仓</CardTitle>
                {loading ? <span className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
                    <Spinner aria-hidden />正在更新披露
                </span> : data?.status === 'partial' && <span className="text-xs text-muted-foreground">部分数据暂未更新</span>}
            </div>
            {query.error && <ErrorNotice message={query.error.message} onRetry={() => void query.refetch()} />}
            {data?.allocations.length ? <DisclosureTabs data={data} /> : !query.error && (
                loading ? <Skeleton className="h-40" /> : data?.status === 'unavailable'
                    ? <ErrorNotice message="暂时无法获取基金持仓，请稍后刷新。" />
                    : <EmptyState title="暂无持仓披露" description="基金发布报告后可查看资产分布及重仓明细。" />
            )}
        </Card>
    )
}

function DisclosureTabs({ data }: { data: FundDisclosureResponse }) {
    const latest = data.allocations[0]
    const noStocks = latest?.stock === 0 && !latest.depositaryReceipts
    const empty = <EmptyState title={noStocks ? '暂无股票持仓' : '暂无股票明细'}
        description={noStocks ? '最近一期资产配置中股票占比为零。' : '目前仅有资产配置数据。'} />
    return (
        <Tabs defaultValue="allocation" className="min-w-0 gap-4">
            <TabsList className="segmented-tabs max-sm:[&_svg]:hidden max-sm:[&_button]:px-2!" aria-label="基金持仓类型">
                <TabsTrigger value="allocation"><ChartPie aria-hidden />资产分布</TabsTrigger>
                <TabsTrigger value="industry"><Factory aria-hidden />行业分布</TabsTrigger>
                <TabsTrigger value="top"><ListOrdered aria-hidden />十大重仓</TabsTrigger>
            </TabsList>
            <TabsContent value="allocation" keepMounted><AllocationPanel rows={data.allocations} /></TabsContent>
            <TabsContent value="industry" keepMounted>
                {data.industries.length ? <IndustryPanel rows={data.industries} /> : empty}
            </TabsContent>
            <TabsContent value="top" keepMounted>
                {data.topHoldings.length ? <TopHoldingsPanel rows={data.topHoldings} /> : empty}
            </TabsContent>
        </Tabs>
    )
}
