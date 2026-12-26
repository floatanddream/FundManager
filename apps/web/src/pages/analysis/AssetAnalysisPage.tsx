import { useState } from 'react'
import type { AssetAnalysisIssue, AssetAnalysisPeriod } from '@fundmanager/contracts'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ChartPie, Clock3, Info, TrendingDown, TrendingUp } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ErrorNotice } from '@/components/ErrorNotice'
import { navigate } from '@/app/routes'
import { formatDate, percentage, profitClass } from '@/lib/format'
import { useAssetAnalysis } from '@/queries/asset-analysis'
import { useAssetIndustries } from '@/queries/ledger'
import type { LedgerSession } from '@/stores/session'
import { ContributionPanel } from './ContributionPanel'
import { HoldingsBreakdown } from './HoldingsBreakdown'

const issueLabels: Record<AssetAnalysisIssue['reason'], string> = {
    delayed_nav: '净值延迟，使用最近共同确认日',
    no_common_date: '无法确定共同确认日',
    missing_baseline: '缺少期初基准净值',
    missing_nav: '区间内缺少确认净值',
    calendar_unavailable: '交易日历无法确认',
    insufficient_history: '可用历史不足',
}

/** 分别读取收益指标和完整披露覆盖率，允许两部分独立重试。 */
export function AssetAnalysisPage({ session }: { session: LedgerSession }) {
    const [period, setPeriod] = useState<AssetAnalysisPeriod>('1m')
    const analysis = useAssetAnalysis(session, period)
    const industries = useAssetIndustries(session, 'full')
    const data = analysis.data
    const disclosure = industries.data
    // 与资产页保持一致，只有报告日期但没有可核对的行业时，不能推断真实覆盖率为零。
    const hasReports = disclosure && disclosure.totalValue > 0 && disclosure.industries.length > 0
        && disclosure.funds.some((fund) => fund.reportDate !== null)
    const issues = data?.issues ?? []
    const delayedCount = issues.filter(issue => issue.reason === 'delayed_nav').length
    const incomplete = data?.status === 'incomplete'

    return (
        <>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                    <h2 className="text-base font-semibold">持仓概览</h2>
                    {data && data.status !== 'empty' && (
                        <p className="text-xs text-muted-foreground">
                            {data.baselineDate && formatDate(data.baselineDate) + ' 至 '}
                            {data.endDate ? formatDate(data.endDate) : '暂无共同确认日'} · {data.fundCount} 只基金
                        </p>
                    )}
                </div>
                <ToggleGroup className="segmented-tabs" value={[period]} size="sm" aria-label="收益区间"
                    onValueChange={([next]) => {
                        if (next === '1m' || next === '3m' || next === '1y') setPeriod(next)
                    }}>
                    <ToggleGroupItem value="1m">近1月</ToggleGroupItem>
                    <ToggleGroupItem value="3m">近3月</ToggleGroupItem>
                    <ToggleGroupItem value="1y">近1年</ToggleGroupItem>
                </ToggleGroup>
            </div>
            <Card className="metric-grid analysis-overview" aria-label="持仓分析指标">
                <div className="metric-primary">
                    <span><TrendingUp aria-hidden />区间收益率</span>
                    <strong className={data?.status === 'ready' ? profitClass(data.returnPercent) : ''}>
                        {data?.status === 'ready'
                            ? (data.returnPercent > 0 ? '+' : '') + percentage.format(data.returnPercent) + '%'
                            : '--'}
                    </strong>
                </div>
                <div className="metric-primary">
                    <span><TrendingDown aria-hidden />最大回撤</span>
                    <strong className={data?.status === 'ready' ? profitClass(data.maxDrawdown) : ''}>
                        {data?.status === 'ready' ? percentage.format(data.maxDrawdown) + '%' : '--'}
                    </strong>
                </div>
                <div className="metric-primary">
                    <span>
                        <ChartPie aria-hidden />披露覆盖率
                        {disclosure && (
                            <Popover>
                                <PopoverTrigger render={<Button variant="ghost" size="icon-sm" className="-my-2" />}
                                    aria-label="查看披露覆盖率说明和报告期">
                                    <Info />
                                </PopoverTrigger>
                                <PopoverContent
                                    className="grid w-80 max-w-[88vw] gap-3 rounded-lg border bg-popover p-4 text-sm shadow-lg">
                                    <PopoverTitle className="font-medium">披露覆盖率</PopoverTitle>
                                    <PopoverDescription className="text-muted-foreground">
                                        按最近完整持仓报告计算，表示可匹配行业的资产占当前持仓总市值的比例，不随收益区间变化。
                                    </PopoverDescription>
                                    <ul className="max-h-[40dvh] space-y-2 overflow-y-auto text-xs">
                                        {disclosure.funds.map(fund => (
                                            <li key={fund.fundCode} className="flex justify-between gap-3">
                                                <span>{fund.fundName}（{fund.fundCode}）</span>
                                                <span className="shrink-0 text-muted-foreground">
                                                    {fund.reportDate ? formatDate(fund.reportDate) : '暂无完整报告'}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </PopoverContent>
                            </Popover>
                        )}
                    </span>
                    <strong>{hasReports && disclosure ? percentage.format(disclosure.coverage) + '%' : '--'}</strong>
                    {!industries.isPending && !industries.error && !hasReports && <small>暂无可核对的完整持仓</small>}
                </div>
            </Card>
            {(analysis.isPending || industries.isPending) && (
                <p role="status" className="text-sm text-muted-foreground">
                    {analysis.isPending ? '正在加载收益指标…' : '正在加载披露…'}
                </p>
            )}
            {analysis.error && <ErrorNotice message={'收益指标加载失败：' + analysis.error.message}
                onRetry={() => void analysis.refetch()} />}
            {industries.error && <ErrorNotice message={'披露覆盖率加载失败：' + industries.error.message}
                onRetry={() => void industries.refetch()} />}
            {data?.status === 'empty' && (
                <Alert className="notice">
                    <span>暂无持有基金，记录交易后即可查看分析。</span>
                    <Button variant="outline" size="sm" onClick={() => navigate({ page: 'ledger' })}>前往交易账本</Button>
                </Alert>
            )}
            {(incomplete || issues.length > 0) && (
                <Alert role="status" className="notice notice-estimate">
                    <Clock3 aria-hidden size={17} />
                    <span>{incomplete ? '数据不足，暂时无法计算区间指标。' : delayedCount + ' 只基金净值尚未更新，已使用最近确认数据。'}</span>
                    {issues.length > 0 && (
                        <Dialog>
                            <DialogTrigger render={<Button variant="ghost" size="sm" />}>查看详情</DialogTrigger>
                            <DialogContent>
                                <DialogHeader>
                                    <DialogTitle>净值更新情况</DialogTitle>
                                    <DialogDescription>以下日期为各项问题首次影响收益计算的日期。</DialogDescription>
                                </DialogHeader>
                                <ul className="max-h-[50dvh] space-y-3 overflow-y-auto text-sm">
                                    {issues.map(issue => (
                                        <li key={issue.reason + ':' + issue.fundCode}>
                                            {[issue.fundCode ?? '账本', issue.date, issueLabels[issue.reason]].filter(Boolean).join(' · ')}
                                        </li>
                                    ))}
                                </ul>
                            </DialogContent>
                        </Dialog>
                    )}
                </Alert>
            )}
            {data?.status === 'ready' && <ContributionPanel data={data} />}
            {data?.status !== 'empty' && <HoldingsBreakdown session={session} />}
        </>
    )
}
