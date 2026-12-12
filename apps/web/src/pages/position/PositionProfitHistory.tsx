import { Alert } from '@/components/ui/alert'
import { Spinner } from '@/components/ui/spinner'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Fragment, useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { ProfitHistoryResponse, ProfitHistoryRow, TradeListItem } from '@fundmanager/contracts'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/EmptyState'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate, formatMoney, formatProfit, formatQuantity, profitClass, tradeTypeLabel, unitPrice } from '@/lib/format'

const pageSize = 20

/** 展示基金每日历史收益，并展开查看当日交易和现金流明细。 */
export function PositionProfitHistory({
    open,
    onOpenChange,
    history,
    trades,
    loading,
    error,
    expandedDate,
    setExpandedDate,
}: {
    open: boolean    //是否展示每日收益(必填)

    onOpenChange: (open: boolean) => void    //同步图表与明细的展开状态(必填)

    history: ProfitHistoryResponse | null

    trades: TradeListItem[]

    loading: boolean

    error: string | undefined

    expandedDate: string | null

    setExpandedDate: (date: string | null) => void
}) {
    const [visibleCount, setVisibleCount] = useState(pageSize)
    const rows = history?.rows ?? []
    const historyLabel = rows.length ? `查看 ${rows.length} 天` : '展开'
    const visibleRows = rows.slice(-visibleCount).reverse()
    // 图中可能选中多年前的日期，只附加这一行，避免一次渲染几千条明细。
    const selected = expandedDate ? rows.find((row) => row.date === expandedDate) : undefined
    if (selected && !visibleRows.includes(selected)) visibleRows.push(selected)

    useEffect(() => {
        if (open && selected) document.getElementById(`profit-history-${selected.date}`)?.scrollIntoView({ block: 'center' })
    }, [open, selected])

    return (
        <Collapsible open={open} onOpenChange={onOpenChange} render={<Card className="panel-card position-history-card" />}>
            <CardHeader className="panel-header">
                <CardTitle>每日收益明细</CardTitle>
                <CollapsibleTrigger render={<Button variant="ghost" size="sm" />}>
                    {open ? '收起' : error ? '读取失败' : history?.status === 'pending' ? '净值补齐中' : historyLabel}
                    <ChevronDown aria-hidden="true" className={open ? 'rotate-180' : ''} />
                </CollapsibleTrigger>
            </CardHeader>
            <CollapsibleContent render={<CardContent className="table-container" />}>
                {error ? <Alert variant="destructive" className="notice notice-error mb-4">历史收益读取失败：{error}</Alert> : null}
                {history?.status === 'pending' ? (
                    <Alert role="status" className="notice notice-estimate mb-4">
                        历史净值尚未补齐，以下明细基于当前已有数据计算，后续补齐后会更新。
                    </Alert>
                ) : null}
                {loading && !history ? (
                    <div className="loading-state"><Spinner />正在读取历史净值与收益…</div>
                ) : error && !history ? null : visibleRows.length === 0 ? (
                    <EmptyState
                        title={history?.status === 'pending' ? '历史净值正在补齐' : '暂无历史收益明细'}
                        description={history?.status === 'pending'
                            ? '补齐后会显示每日持仓和收益。'
                            : '该基金还没有可用于计算的确认净值。'}
                    />
                ) : (
                    <>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>净值日期</TableHead>
                                    <TableHead className="numeric-cell">单位净值</TableHead>
                                    <TableHead className="numeric-cell">持有份额</TableHead>
                                    <TableHead className="numeric-cell">持仓成本</TableHead>
                                    <TableHead className="numeric-cell">当日收益</TableHead>
                                    <TableHead className="numeric-cell">累计盈亏</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {visibleRows.map((row) => (
                                    <Fragment key={row.date}>
                                        <TableRow id={`profit-history-${row.date}`}>
                                            <TableCell>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    aria-expanded={expandedDate === row.date}
                                                    onClick={() => setExpandedDate(expandedDate === row.date ? null : row.date)}
                                                >
                                                    <ChevronDown aria-hidden="true"
                                                        className={expandedDate === row.date ? 'rotate-180' : ''} />
                                                    {formatDate(row.date)}
                                                </Button>
                                            </TableCell>
                                            <TableCell className="numeric-cell">{unitPrice.format(row.nav)}</TableCell>
                                            <TableCell className="numeric-cell">{formatQuantity(row.shares)}</TableCell>
                                            <TableCell className="numeric-cell">{formatMoney(row.cost)}</TableCell>
                                            <TableCell
                                                className={`numeric-cell ${row.dailyProfit === null ? '' : profitClass(row.dailyProfit)}`}
                                            >
                                                {row.dailyProfit === null ? '--' : formatProfit(row.dailyProfit)}
                                            </TableCell>
                                            <TableCell className={`numeric-cell ${profitClass(row.totalProfit)}`}>
                                                {formatProfit(row.totalProfit)}
                                            </TableCell>
                                        </TableRow>
                                        {expandedDate === row.date ? (
                                            <TableRow key={`${row.date}-details`}>
                                                <TableCell colSpan={6}>
                                                    <DayDetails row={row} trades={trades} />
                                                </TableCell>
                                            </TableRow>
                                        ) : null}
                                    </Fragment>
                                ))}
                            </TableBody>
                        </Table>
                        {visibleCount < rows.length ? (
                            <div className="history-pagination">
                                <Button variant="outline" onClick={() => setVisibleCount((count) => count + pageSize)}>
                                    显示更早的收益记录
                                </Button>
                            </div>
                        ) : null}
                    </>
                )}
            </CollapsibleContent>
        </Collapsible>
    )
}

function DayDetails({ row, trades }: { row: ProfitHistoryRow; trades: TradeListItem[] }) {
    const related = trades.filter((trade) => row.tradeIds.includes(trade.id))
    return (
        <div className="history-day-details">
            <dl className="history-cash-breakdown">
                <div><dt>市值</dt><dd>{formatMoney(row.value)}</dd></div>
                <div><dt>持有盈亏</dt><dd className={profitClass(row.holdingProfit)}>{formatProfit(row.holdingProfit)}</dd></div>
                <div><dt>已实现盈亏</dt><dd className={profitClass(row.realizedProfit)}>{formatProfit(row.realizedProfit)}</dd></div>
                <div><dt>单位成本</dt><dd>{row.unitCost === null ? '--' : unitPrice.format(row.unitCost)}</dd></div>
                <div><dt>申购实付</dt><dd>{formatMoney(row.buyAmount)}</dd></div>
                <div><dt>赎回实收</dt><dd>{formatMoney(row.sellAmount)}</dd></div>
                <div><dt>现金分红</dt><dd>{formatMoney(row.cashDividend)}</dd></div>
                <div><dt>红利再投</dt><dd>{formatMoney(row.reinvestmentAmount)}</dd></div>
            </dl>
            {related.length > 0 ? (
                <ul className="history-trade-list">
                    {related.map((trade) => (
                        <li key={trade.id}>
                            <span>{formatDate(trade.date)} · {tradeTypeLabel(trade.type)}</span>
                            <span>{'shares' in trade && typeof trade.shares === 'number'
                                ? `${formatQuantity(trade.shares)} 份`
                                : '现金入账'}</span>
                            <strong>{formatMoney(trade.type === 'dividend_reinvestment' ? trade.dividendAmount : trade.cashAmount)}</strong>
                        </li>
                    ))}
                </ul>
            ) : <p className="text-sm text-muted-foreground">当日没有关联交易。</p>}
        </div>
    )
}
