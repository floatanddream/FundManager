import { useState } from 'react'
import type { TopHoldingsSummary } from '@fundmanager/contracts'
import { formatDate, formatProfit, profitClass } from '@/lib/format'
import { ReportDateSelect } from './ReportDateSelect'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

/** 按报告期展示前十重仓和与上个可比报告期的权重差。 */
export function TopHoldingsPanel({ rows }: { rows: TopHoldingsSummary[] }) {
    const [selectedDate, setSelectedDate] = useState('')
    const current = rows.find((row) => row.reportDate === selectedDate) ?? rows[0]

    if (!current) return <p className="text-sm text-muted-foreground">暂无重仓股披露</p>

    return <div className="grid min-w-0 grid-cols-1 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
                <p className="text-sm font-medium">
                    {current.stocks.length === 10 ? '前十' : `前 ${current.stocks.length} 只`}合计占净值
                    <span className="ml-2 font-semibold tabular-nums">{current.total.toFixed(2)}%</span>
                </p>
                <p className="text-xs text-muted-foreground">
                    {current.full ? '完整持仓' : '部分披露'}
                    {current.previousDate ? ' · 对比 ' + formatDate(current.previousDate) : ' · 暂无可比数据'}
                </p>
            </div>
            <ReportDateSelect label="重仓报告期" rows={rows} value={current.reportDate} onChange={setSelectedDate} />
        </div>
        <Table>
            <TableHeader><TableRow>
                <TableHead>股票</TableHead><TableHead className="text-right">占比</TableHead>
                <TableHead className="text-right">变化（百分点）</TableHead>
            </TableRow></TableHeader>
            <TableBody>
                {current.stocks.map((stock) => <TableRow key={stock.code}>
                    <TableCell><span className="font-medium whitespace-normal wrap-anywhere">{stock.name}</span>
                        <span className="block text-xs text-muted-foreground sm:ml-2 sm:inline">{stock.code}</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{stock.weight.toFixed(2)}%</TableCell>
                    <TableCell className="text-right tabular-nums">
                        {stock.change !== null
                            ? <span className={profitClass(stock.change)}>{formatProfit(stock.change)}</span>
                            : !stock.entered && <span className="text-muted-foreground">—</span>}
                        {stock.entered && <span className="block text-xs text-primary sm:ml-2 sm:inline">新进前十</span>}
                    </TableCell>
                </TableRow>)}
            </TableBody>
        </Table>
    </div>
}
