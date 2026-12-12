import type { FundListItem, FundListQuery } from '@fundmanager/contracts'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { openHeldFund } from '@/app/fund-search'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate, formatProfit, profitClass, unitPrice } from '@/lib/format'

interface TableProps {
    items: FundListItem[]    //服务端已排序的当前页(必填)

    query: FundListQuery    //当前排序字段及方向(必填)

    update: (patch: FundListQuery) => void    //切换排序后回到第一页(必填)
}

/** 窄屏将类型和净值日期移到对应数值下方，保留实际估值日期。 */
export function FundTable({ items, query, update }: TableProps) {
    function heading(field: NonNullable<FundListQuery['sortBy']>, label: string) {
        const active = query.sortBy === field
        const ascending = query.order === 'asc'
        const Icon = active ? (ascending ? ArrowUp : ArrowDown) : ArrowUpDown
        const order = active ? (ascending ? 'desc' : 'asc') : (field === 'fundCode' ? 'asc' : 'desc')
        return (
            <TableHead className={field === 'fundCode' ? 'text-left' : 'text-right'}
                aria-sort={active ? (ascending ? 'ascending' : 'descending') : 'none'}>
                <Button variant="ghost" size="sm"
                    className={`-mx-2 max-sm:-mx-1 max-sm:gap-0.5 max-sm:px-1 max-sm:text-xs ${active ? 'text-primary' : ''}`}
                    onClick={() => update({ sortBy: field, order })}>
                    {label}<Icon aria-hidden />
                </Button>
            </TableHead>
        )
    }
    return (
        <Table aria-label="基金查询结果" className="tabular-nums max-sm:[&_td]:px-1 max-sm:[&_th]:px-1 max-sm:text-xs">
            <TableHeader className="bg-muted/60">
                <TableRow>
                    {heading('fundCode', '基金代码')}
                    <TableHead className="hidden md:table-cell">类型</TableHead>
                    <TableHead className="hidden text-right md:table-cell">净值日期</TableHead>
                    {heading('nav', '单位净值')}
                    {heading('dailyChangePercent', '日涨跌幅')}
                </TableRow>
            </TableHeader>
            <TableBody>
                {items.map((fund) => {
                    const date = fund.navDate ? formatDate(fund.navDate) : '--'
                    const change = fund.dailyChangePercent
                    return (
                        <TableRow key={fund.fundCode}>
                            <TableCell className="w-[40%] py-3 whitespace-normal">
                                {fund.isHeld ? (
                                    <Button variant="link" className="h-auto p-0 text-left whitespace-normal"
                                        onClick={() => openHeldFund(fund.fundCode)}>
                                        {fund.fundName}
                                    </Button>
                                ) : <span className="font-medium">{fund.fundName}</span>}
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                    {fund.fundCode}
                                    {fund.isHeld && <Badge variant="secondary" className="text-primary">持有</Badge>}
                                    <span className="md:hidden">{fund.fundType}</span>
                                </div>
                            </TableCell>
                            <TableCell className="hidden text-muted-foreground md:table-cell">{fund.fundType}</TableCell>
                            <TableCell className="hidden text-right text-muted-foreground md:table-cell">{date}</TableCell>
                            <TableCell className="text-right">
                                {fund.nav === null ? '--' : unitPrice.format(fund.nav)}
                                <div className="mt-1 text-xs text-muted-foreground md:hidden">{date}</div>
                            </TableCell>
                            <TableCell className="text-right font-medium">
                                {change === null ? '--' : <span className={profitClass(change)}>{formatProfit(change)}%</span>}
                            </TableCell>
                        </TableRow>
                    )
                })}
            </TableBody>
        </Table>
    )
}
