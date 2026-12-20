import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { IndustrySummary } from '@fundmanager/contracts'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatDate, percentage } from '@/lib/format'

const reportModes = [
    { value: 'full', label: '最近完整持仓' },
    { value: 'latest', label: '最新披露' },
] as const

/** 按报告期切换申万二级行业持仓并查看行业内股票。 */
export function IndustryPanel({ rows }: { rows: IndustrySummary[] }) {
    const [mode, setMode] = useState<'full' | 'latest'>(rows.some((row) => row.full) ? 'full' : 'latest')
    const [expanded, setExpanded] = useState<string | null>(null)
    const complete = rows.find((row) => row.full)
    const report = mode === 'full' ? complete ?? rows[0] : rows[0]
    const hasPeriodOptions = complete && complete.reportDate !== rows[0]?.reportDate
    if (!report) return null

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="font-medium">申万二级 · {formatDate(report.reportDate)}</span>
                    <span className="text-muted-foreground">{report.full ? '完整持仓' : '部分披露'}</span>
                    <span className="text-muted-foreground">
                        已分类占净值 {report.coverage === null ? '--' : percentage.format(report.coverage) + '%'}
                    </span>
                </div>
                {hasPeriodOptions && <Select value={mode} onValueChange={(value) => {
                    if (value === 'full' || value === 'latest') {
                        setMode(value)
                        setExpanded(null)
                    }
                }}>
                    <SelectTrigger aria-label="选择持仓报告">
                        <SelectValue>{reportModes.find((item) => item.value === mode)?.label}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                        {reportModes.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                    </SelectContent>
                </Select>}
            </div>
            {!complete && <p className="text-xs text-muted-foreground">暂无完整报告，显示最新披露。</p>}
            {report.industries.length ? <div className="divide-y rounded-lg border">
                {report.industries.map((industry) => {
                    const isExpanded = expanded === industry.name
                    return (
                        <Collapsible key={industry.name} open={isExpanded} onOpenChange={(open) => {
                            setExpanded(open ? industry.name : null)
                        }}>
                            <CollapsibleTrigger render={
                                <Button variant="ghost" className="h-auto w-full justify-between rounded-none px-3 py-3" />
                            }>
                                <span className="flex min-w-0 items-center gap-2">
                                    <span className="truncate font-medium">{industry.name}</span>
                                    <span className="shrink-0 text-xs text-muted-foreground">{industry.stocks.length} 只</span>
                                </span>
                                <span className="flex shrink-0 items-center gap-2 tabular-nums">
                                    <span>{percentage.format(industry.weight)}%</span>
                                    <ChevronDown aria-hidden className={'size-4 text-muted-foreground transition-transform ' +
                                        (isExpanded ? 'rotate-180' : '')} />
                                </span>
                            </CollapsibleTrigger>
                            <CollapsibleContent className="border-t bg-muted/20 px-3 py-2">
                                <ul className="space-y-2">
                                    {industry.stocks.map((stock) => (
                                        <li key={stock.code} className="flex items-center justify-between gap-3 text-sm">
                                            <span className="min-w-0 truncate">{stock.name}
                                                <span className="ml-2 text-xs text-muted-foreground">{stock.code}</span>
                                            </span>
                                            <span className="shrink-0 tabular-nums">{percentage.format(stock.weight)}%</span>
                                        </li>
                                    ))}
                                </ul>
                            </CollapsibleContent>
                        </Collapsible>
                    )
                })}
            </div> : <div className="rounded-lg border px-3 py-6 text-center text-sm text-muted-foreground">
                当前报告没有可归类的申万二级行业
            </div>}
        </div>
    )
}
