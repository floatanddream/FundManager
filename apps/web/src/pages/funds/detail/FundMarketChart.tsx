import { lazy, Suspense } from 'react'
import { CandlestickChart, ChartLine, ChartNoAxesCombined, RefreshCw, TrendingDown } from 'lucide-react'
import { ComparisonPanel, DrawdownPanel } from './FundAnalysis'
import type { FundPerformanceQuery } from '@fundmanager/contracts'
import { FundPerformance } from '@/components/fund/FundPerformance'
import { fundPeriods } from '@/lib/fund-periods'
import { TrendControls } from '@/components/fund/TrendControls'
import { EmptyState } from '@/components/EmptyState'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatDate } from '@/lib/format'
import { useFundKlines } from '@/queries/fund-history'
import type { LedgerSession } from '@/stores/session'

const KlineChart = lazy(() => import('@/components/fund/FundKlineChart'))

export interface ChartProps {
    session: LedgerSession    //当前账本会话(必填)

    fundCode: string    //基金代码(必填)

    selection: FundPerformanceQuery    //净值和成交行情共享的时间范围与周期(必填)

    onChange: (next: FundPerformanceQuery) => void    //同步阶段表现的选中范围(必填)
}

/** 只有交易所名单确认的 ETF 显示 K 线入口，切换视图时保留自定义日期。 */
export function FundMarketChart({ isEtf, ...props }: ChartProps & { isEtf: boolean | null }) {
    return (
        <Tabs key={props.fundCode} defaultValue="nav" className="min-w-0 gap-3">
            <TabsList className="segmented-tabs max-sm:[&_svg]:hidden" aria-label="行情类型">
                <TabsTrigger value="nav"><ChartLine aria-hidden />净值走势</TabsTrigger>
                <TabsTrigger value="comparison"><ChartNoAxesCombined aria-hidden />收益对比</TabsTrigger>
                <TabsTrigger value="drawdown"><TrendingDown aria-hidden />回撤分析</TabsTrigger>
                {isEtf && <TabsTrigger value="trade"><CandlestickChart aria-hidden />交易 K 线</TabsTrigger>}
            </TabsList>
            <TabsContent value="nav"><FundPerformance {...props} /></TabsContent>
            <TabsContent value="comparison"><ComparisonPanel {...props} /></TabsContent>
            <TabsContent value="drawdown"><DrawdownPanel {...props} /></TabsContent>
            {isEtf && <TabsContent value="trade"><TradingPanel {...props} /></TabsContent>}
        </Tabs>
    )
}

function TradingPanel({ session, fundCode, selection, onChange }: ChartProps) {
    const { data, error, isPending, isFetching, refetch } = useFundKlines(session, fundCode, selection)
    const latest = data?.bars.at(-1)
    const source = data?.source === 'sina' ? '新浪财经' : data?.source === 'eastmoney' ? '东方财富' : null
    const loading = <Skeleton className="h-96 w-full" role="status" aria-label="正在读取成交行情" />

    return (
        <Card className="panel-card detail-history-card min-w-0">
            <CardHeader className="panel-header trend-header">
                <div>
                    <CardTitle>场内成交价格</CardTitle>
                    <p>{latest && `截至 ${formatDate(latest.date)} · `}{source && `${source} · `}不复权</p>
                </div>
                <TrendControls key={selection.period} query={selection} periods={fundPeriods} allLabel="上市以来" onChange={onChange} />
            </CardHeader>
            <CardContent className="min-w-0">
                {error && <ErrorNotice message={error.message} onRetry={() => void refetch()} />}
                {isPending && loading}
                {data?.status === 'unavailable' && (
                    <ErrorNotice message="暂时无法获取 ETF 成交行情" onRetry={() => void refetch()} />
                )}
                {data?.status === 'stale' && (
                    <div className="mb-3 flex items-center justify-between gap-2 text-sm text-muted-foreground" role="status">
                        行情更新失败，当前显示已保存的记录
                        <Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
                            <RefreshCw aria-hidden />重试
                        </Button>
                    </div>
                )}
                {data?.status === 'unsupported' && <EmptyState title="暂无场内行情" description="请切换至净值走势。" />}
                {data?.status === 'empty' && <EmptyState title="所选区间没有成交记录" description="请调整日期范围。" />}
                {data && data.bars.length > 0 && (
                    <Suspense fallback={loading}>
                        <KlineChart bars={data.bars} interval={data.interval} />
                    </Suspense>
                )}
            </CardContent>
        </Card>
    )
}
