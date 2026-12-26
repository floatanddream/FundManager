import { Fragment, useState } from 'react'
import type { AssetOverlapResponse, OverlapStock } from '@fundmanager/contracts'
import { ChevronDown, ChevronUp, Copy, Info } from 'lucide-react'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate, formatMoney, percentage } from '@/lib/format'
import type { useAssetOverlap } from '@/queries/asset-overlap'

function emptyMessage(data: AssetOverlapResponse) {
    if (!data.fundCount) return '暂无持有基金'
    if (data.funds.every(fund => fund.scope === 'noStocks')) return '当前基金暂无直接股票持仓'
    if (data.fundCount < 2) return '至少持有两只基金才能分析重叠'
    if (data.comparableFundCount >= 2) return '已披露持股中未发现重叠'
    if (data.funds.every(fund => fund.scope === 'missing')) {
        return data.view === 'full' ? '暂无完整持仓，可切换至最新季度' : '暂无可用的持仓报告'
    }
    return '可比较的基金持仓不足两只'
}

function StockContributions({ stock }: { stock: OverlapStock }) {
    return (
        <div className="grid gap-3 rounded-lg bg-muted/40 p-3">
            <p className="text-xs font-medium text-muted-foreground">来源基金贡献</p>
            {stock.contributions.map(item => (
                <div key={item.fundCode} className="grid gap-2 border-t pt-3 first:border-0 first:pt-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-1">
                        <span className="min-w-0 break-words text-sm font-medium">{item.fundName} · {item.fundCode}</span>
                        <span className="text-xs text-muted-foreground">{formatDate(item.reportDate)}</span>
                    </div>
                    <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
                        <div>
                            <dt className="text-xs text-muted-foreground">占基金净值</dt>
                            <dd className="tabular-nums">{percentage.format(item.stockWeight)}%</dd>
                        </div>
                        <div>
                            <dt className="text-xs text-muted-foreground">组合贡献</dt>
                            <dd className="tabular-nums">{percentage.format(item.weight)}%</dd>
                        </div>
                        <div>
                            <dt className="text-xs text-muted-foreground">折算金额</dt>
                            <dd className="tabular-nums">{formatMoney(item.estimatedValue)}</dd>
                        </div>
                    </dl>
                </div>
            ))}
        </div>
    )
}

/** 按直接披露的持股展示组合重叠及来源基金贡献。 */
export function OverlapPanel({ query }: { query: ReturnType<typeof useAssetOverlap> }) {
    const [expanded, setExpanded] = useState<string | null>(null)
    const [showAll, setShowAll] = useState(false)
    const data = query.data
    const stocks = data ? (showAll ? data.stocks : data.stocks.slice(0, 10)) : []

    return (
        <Card className="min-w-0 gap-4 px-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                    <Copy className="size-4 text-muted-foreground" aria-hidden />
                    <h3 className="font-semibold">重叠股票</h3>
                    <Popover>
                        <PopoverTrigger render={<Button variant="ghost" size="icon-sm" />} aria-label="查看重叠股票计算说明">
                            <Info />
                        </PopoverTrigger>
                        <PopoverContent className="grid w-80 max-w-[88vw] gap-2 rounded-lg border bg-popover p-4 text-sm shadow-lg">
                            <PopoverTitle>重叠股票怎么算？</PopoverTitle>
                            <PopoverDescription>至少两只持有基金直接披露同一股票时计入。</PopoverDescription>
                            <p>折算金额按当前基金市值乘以报告中股票占基金净值的比例估算。</p>
                            <p>组合权重以全部持有基金的总市值为分母。联接基金暂不展开目标 ETF。</p>
                        </PopoverContent>
                    </Popover>
                </div>
                {data && <span className="text-sm text-muted-foreground">{data.overlapCount} 只</span>}
            </div>
            {query.isPending && <p className="text-sm text-muted-foreground" role="status">正在读取重叠股票…</p>}
            {query.error && <ErrorNotice
                message={data ? '持股披露更新失败，当前显示上次查询结果。' : '重叠股票加载失败：' + query.error.message}
                onRetry={() => void query.refetch()} />}
            {data && !stocks.length && (
                <div className="grid justify-items-center gap-2 py-8 text-center">
                    <Copy className="size-6 text-muted-foreground" aria-hidden />
                    <p className="text-sm font-medium">{emptyMessage(data)}</p>
                    {data.comparableFundCount >= 2 && (
                        <p className="text-xs text-muted-foreground">已比较 {data.comparableFundCount} 只基金的直接持股</p>
                    )}
                </div>
            )}
            {data && stocks.length > 0 && (
                <>
                    <Table className="tabular-nums">
                        <TableHeader>
                            <TableRow>
                                <TableHead>股票</TableHead>
                                <TableHead className="text-right">组合权重</TableHead>
                                <TableHead className="hidden text-right sm:table-cell">折算金额</TableHead>
                                <TableHead className="hidden text-right sm:table-cell">涉及基金</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {stocks.map(stock => {
                                const open = expanded === stock.stockCode
                                return (
                                    <Fragment key={stock.stockCode}>
                                        <TableRow className="cursor-pointer" onClick={() => setExpanded(open ? null : stock.stockCode)}>
                                            <TableCell className="whitespace-normal">
                                                <Button variant="ghost" size="sm" aria-expanded={open}
                                                    className="h-auto max-w-full justify-start px-0 text-left whitespace-normal">
                                                    {open ? <ChevronUp /> : <ChevronDown />}
                                                    <span className="min-w-0">
                                                        <span className="block break-words font-medium">{stock.stockName}</span>
                                                        <span className="block text-xs text-muted-foreground">
                                                            {stock.stockCode} · {stock.industry ?? '行业未分类'}
                                                        </span>
                                                    </span>
                                                </Button>
                                                <span className="block text-xs text-muted-foreground sm:hidden">
                                                    {formatMoney(stock.estimatedValue)} · {stock.fundCount}/{data.fundCount} 只基金
                                                </span>
                                            </TableCell>
                                            <TableCell className="text-right">{percentage.format(stock.weight)}%</TableCell>
                                            <TableCell className="hidden text-right sm:table-cell">
                                                {formatMoney(stock.estimatedValue)}
                                            </TableCell>
                                            <TableCell className="hidden text-right sm:table-cell">
                                                {stock.fundCount}/{data.fundCount}
                                            </TableCell>
                                        </TableRow>
                                        {open && <TableRow><TableCell colSpan={4} className="whitespace-normal">
                                            <StockContributions stock={stock} />
                                        </TableCell></TableRow>}
                                    </Fragment>
                                )
                            })}
                        </TableBody>
                    </Table>
                    {data.stocks.length > 10 && (
                        <Button variant="outline" size="sm" onClick={() => setShowAll(!showAll)}>
                            {showAll ? '收起至前十只' : `查看全部 ${data.stocks.length} 只`}
                        </Button>
                    )}
                </>
            )}
        </Card>
    )
}
