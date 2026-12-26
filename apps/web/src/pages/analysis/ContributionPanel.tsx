import type { AnalysisCashFlow, AssetAnalysisResponse } from '@fundmanager/contracts'
import { Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatMoney, formatProfit, profitClass } from '@/lib/format'
import { ContributionChart } from './ContributionChart'

type ReadyAnalysis = Extract<AssetAnalysisResponse, { status: 'ready' }>

function FlowCells({ flow }: { flow: AnalysisCashFlow }) {
    return <>
        <TableCell>{formatMoney(flow.openingValue)}</TableCell>
        <TableCell>{formatMoney(flow.buyAmount)}</TableCell>
        <TableCell>{formatMoney(flow.sellAmount)}</TableCell>
        <TableCell>{formatMoney(flow.cashDividend)}</TableCell>
        <TableCell>{formatMoney(flow.closingValue)}</TableCell>
    </>
}

/** 只展示已可核对的分析结果，图表和明细共用同一组金额和排序。 */
export function ContributionPanel({ data }: { data: ReadyAnalysis }) {
    return <Card className="min-w-0 gap-5 px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
                <div className="flex items-center gap-1">
                    <h2 className="font-semibold">收益贡献</h2>
                    <Popover>
                        <PopoverTrigger render={<Button variant="ghost" size="icon-sm" />} aria-label="查看收益贡献计算说明">
                            <Info />
                        </PopoverTrigger>
                        <PopoverContent className="grid w-80 max-w-[88vw] gap-2 rounded-lg border bg-popover p-4 text-sm shadow-lg">
                            <PopoverTitle>区间盈亏怎么算？</PopoverTitle>
                            <PopoverDescription>期末市值 − 期初市值 − 申购实付 + 赎回实收 + 现金分红。</PopoverDescription>
                            <p>实付和实收已计手续费。红利再投计入份额。区间内首次建仓的基金期初市值为零。</p>
                            <p>收益率按日复合，只有建仓日时显示为 —。合计收益率按组合计算。</p>
                        </PopoverContent>
                    </Popover>
                </div>
                <p className="text-xs text-muted-foreground">仅统计当前持有基金，已清仓基金不计入</p>
            </div>
            <div className="text-right">
                <p className="text-xs text-muted-foreground">区间盈亏（元）</p>
                <strong className={'text-xl tabular-nums ' + profitClass(data.totalProfit)}>{formatProfit(data.totalProfit)}</strong>
            </div>
        </div>
        <ContributionChart rows={data.contributions} />
        <h3 className="border-t pt-5 text-sm font-semibold">现金流与收益明细</h3>
        <Table className="tabular-nums [&_td:not(:first-child)]:text-right [&_th:not(:first-child)]:text-right">
            <TableHeader><TableRow>
                <TableHead>基金</TableHead>
                <TableHead>区间盈亏</TableHead>
                <TableHead>收益率</TableHead>
                <TableHead>期初市值</TableHead>
                <TableHead>申购实付</TableHead>
                <TableHead>赎回实收</TableHead>
                <TableHead>现金分红</TableHead>
                <TableHead>期末市值</TableHead>
            </TableRow></TableHeader>
            <TableBody>
                {data.contributions.map(row => <TableRow key={row.fundCode}>
                    <TableCell>
                        <span className="block min-w-28 max-w-56 font-medium whitespace-normal">{row.fundName}</span>
                        <span className="text-xs text-muted-foreground">{row.fundCode}</span>
                    </TableCell>
                    <TableCell className={profitClass(row.profit)}>{formatProfit(row.profit)}</TableCell>
                    <TableCell className={row.returnPercent === null ? '' : profitClass(row.returnPercent)}>
                        {row.returnPercent === null ? '—' : formatProfit(row.returnPercent) + '%'}
                    </TableCell>
                    <FlowCells flow={row} />
                </TableRow>)}
                <TableRow className="bg-muted/40 font-semibold">
                    <TableCell>合计</TableCell>
                    <TableCell className={profitClass(data.totalProfit)}>{formatProfit(data.totalProfit)}</TableCell>
                    <TableCell className={profitClass(data.returnPercent)}>{formatProfit(data.returnPercent)}%</TableCell>
                    <FlowCells flow={data.cashFlow} />
                </TableRow>
            </TableBody>
        </Table>
    </Card>
}
