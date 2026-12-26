import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Info } from 'lucide-react'
import type { AssetIndustriesResponse, IndustryView } from '@fundmanager/contracts'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { formatDate, formatMoney, percentage } from '@/lib/format'
import './industry-details.css'

type Industry = AssetIndustriesResponse['industries'][number]
type Fund = Industry['funds'][number]

interface DetailsProps {
    colors: string[];    //按首页环形图排名排列的重点行业颜色(必填)

    data: AssetIndustriesResponse;    //当前视图的组合行业汇总(必填)

    title: string;    //行业分类名称(必填)

    view: IndustryView;    //区分持仓报告与官方行业配置(必填)
}

const periods = { full: '最近完整持仓', latest: '最新季度', official: '官方披露' }

/** 沿用卡片所选报告，展开行业和股票时无需再次查询。 */
export function IndustryDetailsDialog({ data, title, view, colors }: DetailsProps) {
    const dates = new Set(data.funds.map((fund) => fund.reportDate).filter(Boolean))
    const commonDate = dates.size === 1 ? [...dates][0] : null
    const missing = data.funds.filter((fund) => !fund.reportDate)

    return (
        <Dialog>
            <DialogTrigger render={<Button variant="ghost" size="sm" />}>查看全部</DialogTrigger>
            <DialogContent className="industry-dialog flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
                <DialogHeader className="gap-1 border-b px-4 py-4 sm:px-6 sm:pt-6">
                    <div className="flex items-center gap-1 pr-8">
                        <DialogTitle className="text-lg">{title}明细</DialogTitle>
                        <CalculationHelp />
                    </div>
                    <DialogDescription className="text-xs">
                        {periods[view]}
                        {commonDate ? ' · ' + formatDate(commonDate) : dates.size > 1 ? ' · 各基金报告期不同' : ''}
                    </DialogDescription>
                    <dl className="industry-metrics">
                        <div><dt>组合市值</dt><dd>{formatMoney(data.totalValue)}</dd></div>
                        <div><dt>行业覆盖率</dt><dd className="text-primary">{percentage.format(data.coverage)}%</dd></div>
                        <div><dt>未知及其他</dt><dd>{percentage.format(data.unknownWeight)}%</dd></div>
                    </dl>
                </DialogHeader>
                <div className="min-h-0 overflow-y-auto overscroll-contain scroll-pt-10">
                    {data.industries.length > 0 && (
                        <IndustryRanking industries={data.industries} colors={colors} showDate={!commonDate} />
                    )}
                    {data.unknownValue > 0 && (
                        <div className="industry-columns py-4 text-muted-foreground [overflow-wrap:anywhere]">
                            <span>未知及其他资产</span>
                            <span>{formatMoney(data.unknownValue)}</span>
                            <span>{percentage.format(data.unknownWeight)}%</span>
                        </div>
                    )}
                    {missing.length > 0 && (
                        <Collapsible className="border-t px-4 py-3 text-sm sm:px-6">
                            <CollapsibleTrigger render={<Button variant="ghost" size="sm" />}>
                                {missing.length} 只基金暂无对应报告
                                <ChevronDown aria-hidden="true" className="in-aria-expanded:rotate-180" />
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                                {missing.map((fund) => <p className="mt-2" key={fund.fundCode}>{fund.fundName} · {fund.fundCode}</p>)}
                            </CollapsibleContent>
                        </Collapsible>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    )
}

function CalculationHelp() {
    return (
        <Popover>
            <PopoverTrigger render={<Button variant="ghost" size="icon-sm" className="text-muted-foreground" />} aria-label="计算说明">
                <Info />
            </PopoverTrigger>
            <PopoverContent className="grid w-72 max-w-[88vw] gap-2 rounded-lg border bg-popover p-4 text-sm shadow-lg">
                <PopoverTitle className="font-medium">计算说明</PopoverTitle>
                <PopoverDescription className="text-muted-foreground">
                    行业金额按当前持仓市值和报告期权重折算，占比以组合总市值为分母。
                </PopoverDescription>
                <p className="text-muted-foreground">未披露或无法匹配的持仓、现金等非股票资产计入未知及其他。</p>
            </PopoverContent>
        </Popover>
    )
}

const sortLabels = { value: '持仓金额', weight: '占比' } as const
type SortField = keyof typeof sortLabels

function IndustryRanking({ industries, colors, showDate }: { industries: Industry[]; colors: string[]; showDate: boolean }) {
    const [sort, setSort] = useState<{ field: SortField; ascending: boolean }>({ field: 'value', ascending: false })
    // 排序只改变行顺序，颜色始终对应环形图中的原始排名。
    const rows = industries.map((item, index) => ({ item, color: colors[index] ?? 'var(--muted-foreground)' }))
    rows.sort((a, b) => {
        const difference = a.item[sort.field] - b.item[sort.field] || a.item.value - b.item.value
        return sort.ascending ? difference : -difference
    })

    return (
        <>
            <div className="industry-columns industry-head">
                <span>行业</span>
                {(['value', 'weight'] as const).map((field) => {
                    const active = sort.field === field
                    const Icon = !active ? ArrowUpDown : sort.ascending ? ArrowUp : ArrowDown
                    const ascending = active && !sort.ascending
                    return (
                        <Button key={field} size="sm" variant="ghost" className="industry-sort"
                            aria-label={`按${sortLabels[field]}${ascending ? '升序' : '降序'}排列`}
                            aria-pressed={active} onClick={() => setSort({ field, ascending })}>
                            {sortLabels[field]}<Icon aria-hidden="true" className="size-3" />
                        </Button>
                    )
                })}
            </div>
            {rows.map(({ item, color }) => (
                <IndustryRow key={item.name} item={item} color={color} showDate={showDate} />
            ))}
        </>
    )
}

function IndustryRow({ item, color, showDate }: { item: Industry; color: string; showDate: boolean }) {
    const [expanded, setExpanded] = useState(false)
    return (
        <div className="industry-entry border-b">
            <Button variant="ghost" className="industry-columns industry-toggle" aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}>
                <span className="flex min-w-0 items-center gap-2">
                    <ChevronRight className="shrink-0 text-muted-foreground" />
                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                    <span className="whitespace-normal">{item.name}</span>
                </span>
                <span className="font-normal">{formatMoney(item.value)}</span>
                <span className="font-semibold">{percentage.format(item.weight)}%</span>
            </Button>
            {expanded && (
                <div className="divide-y bg-muted/35 px-4 sm:px-6">
                    {item.funds.map((fund) => <FundRow key={fund.fundCode} fund={fund} showDate={showDate} />)}
                </div>
            )}
        </div>
    )
}

function FundRow({ fund, showDate }: { fund: Fund; showDate: boolean }) {
    const [expanded, setExpanded] = useState(false)
    const count = fund.stocks?.length ?? 0
    const summary = (
        <>
            <span className="min-w-0 whitespace-normal">
                <span className="block">{fund.fundName}</span>
                <span className="flex flex-wrap gap-x-3 text-xs font-normal text-muted-foreground">
                    <span>{fund.fundCode}</span>
                    {count > 0 && <span>{count} 只股票</span>}
                    {showDate && <span>报告期 {formatDate(fund.reportDate)}</span>}
                </span>
            </span>
            <span className="ml-auto shrink-0">{formatMoney(fund.value)}</span>
        </>
    )
    if (!count) return <div className="industry-fund">{summary}</div>
    return (
        <div>
            <Button className="industry-fund" variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                <ChevronRight className="shrink-0 text-muted-foreground" />
                {summary}
            </Button>
            {expanded && (
                <ul className="industry-stocks">
                    {fund.stocks?.map((stock) => {
                        const boundary = stock.lastIndexOf(' ')
                        return (
                            <li key={stock}>
                                <span>{boundary < 0 ? stock : stock.slice(0, boundary)}</span>
                                {boundary >= 0 && <span className="text-xs text-muted-foreground">{stock.slice(boundary + 1)}</span>}
                            </li>
                        )
                    })}
                </ul>
            )}
        </div>
    )
}
