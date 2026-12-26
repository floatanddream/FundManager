import type { AssetOverlapResponse, OverlapFund, UnmatchedReason } from '@fundmanager/contracts'
import { CalendarDays, ChevronDown, ClipboardList, Info } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { formatDate } from '@/lib/format'

const scopeLabels: Record<OverlapFund['scope'], string> = {
    full: '完整持仓',
    partial: '部分披露',
    missing: '暂无报告',
    noStocks: '无股票持仓',
}

const reasonLabels: Record<UnmatchedReason['reason'], string> = {
    unknownMarket: '市场无法确认',
    invalidCode: '证券代码无法识别',
    missingFundType: '基金类型缺失',
}

function FundDisclosure({ fund }: { fund: OverlapFund }) {
    return (
        <Collapsible className="border-b first:rounded-t-lg last:rounded-b-lg last:border-b-0">
            <CollapsibleTrigger render={
                <Button variant="ghost" className={
                    'h-auto w-full justify-between gap-3 rounded-[inherit] px-4 py-3 text-left ' +
                    'hover:bg-muted/40 aria-expanded:bg-transparent dark:hover:bg-muted/40 focus-visible:ring-inset'
                } />
            }>
                <span className="min-w-0 space-y-1 whitespace-normal">
                    <span className="block break-words font-medium">{fund.fundName}</span>
                    <span className="block text-xs text-muted-foreground">
                        {fund.fundCode}{fund.isFeeder && ' · 联接基金'}
                        {fund.reportDate && ' · ' + formatDate(fund.reportDate)}
                    </span>
                    {(fund.unmatchedStockCount > 0 || fund.unclassifiedStockCount > 0) && (
                        <span className="block text-xs text-muted-foreground">
                            {[
                                fund.unmatchedStockCount > 0 && `${fund.unmatchedStockCount} 只未匹配`,
                                fund.unclassifiedStockCount > 0 && `${fund.unclassifiedStockCount} 只未分类`,
                            ].filter(Boolean).join(' · ')}
                        </span>
                    )}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                    <Badge variant={fund.scope === 'partial' ? 'outline' : 'secondary'}>
                        {scopeLabels[fund.scope]}
                        {fund.disclosedStockCount > 0 && ` · ${fund.disclosedStockCount} 只`}
                    </Badge>
                    <ChevronDown aria-hidden className="size-4 in-aria-expanded:rotate-180" />
                </span>
            </CollapsibleTrigger>
            <CollapsibleContent className="mx-4 space-y-3 border-t border-border/60 pt-3 pb-4 text-sm">
                <dl className="grid grid-cols-2 gap-3 text-xs [&_dd]:mt-1 [&_dd]:text-sm [&_dd]:font-medium [&_dd]:tabular-nums">
                    <div>
                        <dt className="text-muted-foreground">占组合市值</dt>
                        <dd>{fund.portfolioWeight.toFixed(2)}%</dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">可匹配股票</dt>
                        <dd>{fund.disclosedStockCount - fund.unmatchedStockCount} 只</dd>
                    </div>
                </dl>
                {fund.unmatchedReasons.length > 0 && (
                    <div className="space-y-1">
                        <p className="font-medium">未匹配原因</p>
                        {fund.unmatchedReasons.map(item => (
                            <p key={item.reason} className="text-muted-foreground">{reasonLabels[item.reason]} · {item.count} 只</p>
                        ))}
                    </div>
                )}
                {fund.unclassifiedStockCount > 0 && (
                    <p className="text-muted-foreground">
                        {fund.unclassifiedStockCount} 只股票缺少行业分类，仍可参与重叠匹配。
                    </p>
                )}
                {fund.isFeeder && <p className="text-xs text-muted-foreground">仅统计直接持股，未展开目标 ETF。</p>}
            </CollapsibleContent>
        </Collapsible>
    )
}

/**
 * 汇总当前报告范围的披露情况，并按基金展开核对报告和匹配原因。
 *
 * @param data 当前账本与报告范围的重叠分析结果
 */
export function DisclosureDialog({ data }: { data: AssetOverlapResponse }) {
    const dates = [...new Set(data.funds.flatMap(fund => fund.reportDate ? [fund.reportDate] : []))]
    const dateLabel = dates.length === 0 ? '暂无报告日期'
        : dates.length === 1 ? formatDate(dates[0]) : `涉及 ${dates.length} 个报告期`
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                <span className="inline-flex items-center gap-1"><CalendarDays size={15} aria-hidden />{dateLabel}</span>
                <span>可比较 {data.comparableFundCount}/{data.fundCount} 只基金</span>
            </div>
            <Dialog>
                <DialogTrigger render={<Button variant="outline" size="sm" />}>
                    <ClipboardList aria-hidden />披露详情
                </DialogTrigger>
                <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
                    <DialogHeader className="gap-1 border-b p-4 sm:px-6">
                        <DialogTitle>持仓披露详情</DialogTitle>
                        <DialogDescription>按当前选择的报告范围查看各基金的披露及匹配情况。</DialogDescription>
                    </DialogHeader>
                    <div className="min-h-0 space-y-4 overflow-y-auto p-4 sm:px-6">
                        <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-4">
                            {[
                                ['持有基金', data.fundCount],
                                ['可比较基金', data.comparableFundCount],
                                ['完整持仓', data.funds.filter(fund => fund.scope === 'full').length],
                                ['部分披露', data.funds.filter(fund => fund.scope === 'partial').length],
                            ].map(([label, count]) => (
                                <div key={label}>
                                    <p className="text-xs text-muted-foreground">{label}</p>
                                    <p className="font-semibold tabular-nums">{count} 只</p>
                                </div>
                            ))}
                        </div>
                        <div className="rounded-lg border">
                            {data.funds.map(fund => <FundDisclosure key={fund.fundCode} fund={fund} />)}
                        </div>
                        <Popover>
                            <PopoverTrigger render={<Button variant="ghost" size="sm" className="-ml-2 text-xs text-muted-foreground" />}>
                                <Info aria-hidden />未知及其他资产包括什么？
                            </PopoverTrigger>
                            <PopoverContent side="top" align="start" className="w-80 max-w-[85vw] p-4">
                                <PopoverTitle>未知及其他资产</PopoverTitle>
                                <PopoverDescription className="leading-relaxed">
                                    这部分可能包括未披露或未分类的股票、债券和现金、未展开的目标基金，以及其他资产与负债净额。
                                </PopoverDescription>
                            </PopoverContent>
                        </Popover>
                        {data.mixedReportDates && (
                            <p className="text-xs text-muted-foreground">报告期不同，按各基金所列日期的持仓估算。</p>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    )
}
