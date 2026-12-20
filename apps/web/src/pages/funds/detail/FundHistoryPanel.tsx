import { useState } from 'react'
import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { DatePicker } from '@/components/ui/date-picker'
import { EmptyState } from '@/components/EmptyState'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { beijingToday, formatDate, formatProfit, profitClass, unitPrice } from '@/lib/format'
import { useFundEvents, useFundNavHistory } from '@/queries/fund-history'
import type { LedgerSession } from '@/stores/session'

/** 按需展示历史净值、公开分红和份额折算。 */
export function FundHistoryPanel({ session, fundCode, isMoneyFund }: {
    session: LedgerSession
    fundCode: string
    isMoneyFund: boolean
}) {
    const [tab, setTab] = useState(isMoneyFund ? 'dividends' : 'nav')
    const [page, setPage] = useState(1)
    const [pageSize, setPageSize] = useState<20 | 50 | 100>(20)
    const [startDate, setStartDate] = useState('')
    const [endDate, setEndDate] = useState('')
    const nav = useFundNavHistory(session, fundCode, {
        page, pageSize, ...(startDate ? { startDate } : {}), ...(endDate ? { endDate } : {})
    }, tab === 'nav' && !isMoneyFund)
    const events = useFundEvents(session, fundCode, tab !== 'nav')
    const pageCount = Math.max(1, Math.ceil((nav.data?.total ?? 0) / pageSize))

    return (
        <Card className="min-w-0 gap-4 p-4 sm:p-6">
            <CardHeader className="flex flex-row items-center justify-between p-0">
                <CardTitle>历史数据</CardTitle>
                <span className="text-xs text-muted-foreground">基金公开记录</span>
            </CardHeader>
            <Tabs className="min-w-0" value={tab} onValueChange={(value) => value && setTab(value)}>
                <TabsList className="segmented-tabs w-full sm:w-fit" aria-label="历史数据类型">
                    {!isMoneyFund && <TabsTrigger value="nav">历史净值</TabsTrigger>}
                    <TabsTrigger value="dividends">分红记录</TabsTrigger>
                    <TabsTrigger value="splits">份额折算</TabsTrigger>
                </TabsList>
                {!isMoneyFund && <TabsContent value="nav" className="mt-2 grid min-w-0 grid-cols-1 gap-4">
                    <div className="flex flex-wrap items-center gap-2">
                        <DatePicker id="fund-nav-start" label="开始日期" value={startDate} max={endDate || beijingToday()}
                            clearable onChange={(value) => { setStartDate(value); setPage(1) }} />
                        <span className="text-xs text-muted-foreground">至</span>
                        <DatePicker id="fund-nav-end" label="结束日期" value={endDate} min={startDate || undefined}
                            max={beijingToday()}
                            clearable onChange={(value) => { setEndDate(value); setPage(1) }} />
                        <Select items={{ 20: '20 条 / 页', 50: '50 条 / 页', 100: '100 条 / 页' }}
                            value={String(pageSize)} onValueChange={(value) => {
                            if (value) { setPageSize(Number(value) as 20 | 50 | 100); setPage(1) }
                        }}>
                            <SelectTrigger aria-label="每页记录数" className="w-32"><SelectValue /></SelectTrigger>
                            <SelectContent>{[20, 50, 100].map((size) =>
                                <SelectItem key={size} value={String(size)}>{size} 条 / 页</SelectItem>)}</SelectContent>
                        </Select>
                        {nav.data && <span className="text-xs text-muted-foreground">共 {nav.data.total} 条</span>}
                    </div>
                    <NavTable data={nav.data} isPending={nav.isPending} error={nav.error?.message}
                        retry={() => void nav.refetch()} />
                    {nav.data && nav.data.total > 0 && <div className="flex items-center justify-between gap-2">
                        <span className="text-sm text-muted-foreground">第 {page} / {pageCount} 页</span>
                        <div className="flex gap-2">
                            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>上一页</Button>
                            <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>下一页</Button>
                        </div>
                    </div>}
                </TabsContent>}
                <TabsContent value="dividends" className="mt-2">
                    <DividendTable data={events.data} isPending={events.isPending} error={events.error?.message}
                        retry={() => void events.refetch()} />
                </TabsContent>
                <TabsContent value="splits" className="mt-2">
                    <SplitTable data={events.data} isPending={events.isPending} error={events.error?.message}
                        retry={() => void events.refetch()} />
                </TabsContent>
            </Tabs>
        </Card>
    )
}

function NavTable({ data, isPending, error, retry }: {
    data?: ReturnType<typeof useFundNavHistory>['data']
    isPending: boolean
    error?: string
    retry: () => void
}) {
    if (error) return <ErrorNotice message={error} onRetry={retry} />
    if (isPending) return <div className="grid gap-2" role="status" aria-label="正在加载历史净值">
        <Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" />
    </div>
    if (!data || data.status === 'unavailable') return <ErrorNotice message="历史净值暂不可用" onRetry={retry} />
    if (data.status === 'unsupported') return <EmptyState title="暂不提供净值明细" description="这类基金没有可用的单位净值走势。" />
    if (!data.items.length) return <EmptyState title="暂无历史净值" description="所选日期范围内没有净值记录。" />
    return <>
        {data.status === 'stale' && <p className="text-sm text-muted-foreground">采集服务暂不可用，当前显示账本中已有的确认净值。</p>}
        <div className="overflow-x-auto"><Table>
            <TableHeader><TableRow><TableHead>净值日期</TableHead><TableHead className="text-right">单位净值</TableHead>
                <TableHead className="text-right">累计净值</TableHead>
                <TableHead className="text-right">日涨跌幅</TableHead>
            </TableRow></TableHeader>
            <TableBody>{data.items.map((item) => <TableRow key={item.date}>
                <TableCell>{formatDate(item.date)}</TableCell>
                <TableCell className="text-right tabular-nums">{unitPrice.format(item.nav)}</TableCell>
                <TableCell className="text-right tabular-nums">
                    {item.cumulativeNav == null ? '--' : unitPrice.format(item.cumulativeNav)}
                </TableCell>
                <TableCell className={'text-right tabular-nums ' + (item.changePercent == null ? '' : profitClass(item.changePercent))}>
                    {item.changePercent == null ? '--' : formatProfit(item.changePercent) + '%'}</TableCell>
            </TableRow>)}</TableBody>
        </Table></div>
    </>
}

function HistoryNotice({ data, isPending, error, retry, title, children }: {
    data?: ReturnType<typeof useFundEvents>['data']
    isPending: boolean
    error?: string
    retry: () => void
    title: string
    children: ReactNode
}) {
    if (error) return <ErrorNotice message={error} onRetry={retry} />
    if (isPending) return <div className="grid gap-2" role="status" aria-label="正在加载公开记录">
        <Skeleton className="h-10" /><Skeleton className="h-10" />
    </div>
    if (!data || data.status === 'unavailable') return <div className="grid gap-3">
        <EmptyState title={title} description="暂时无法获取公开记录，可重试。" />
        <Button variant="outline" className="w-fit" onClick={retry}>重试</Button>
    </div>
    return <>
        {data.status === 'stale' && <p className="text-sm text-muted-foreground">公告更新失败，当前显示上次成功获取的记录。</p>}
        {children}
        {data.updatedAt && <p className="mt-3 text-xs text-muted-foreground">
            公告更新于 {new Date(data.updatedAt).toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })}
        </p>}
    </>
}

function DividendTable({ data, isPending, error, retry }: {
    data?: ReturnType<typeof useFundEvents>['data']
    isPending: boolean
    error?: string
    retry: () => void
}) {
    return <HistoryNotice data={data} isPending={isPending} error={error} retry={retry} title="分红记录暂不可用">
        {!data?.dividends.length ? <EmptyState title="暂无分红公告" description="基金尚无可展示的现金分红记录。" />
            : <div className="overflow-x-auto"><Table>
                <TableHeader><TableRow><TableHead>权益登记日</TableHead><TableHead>除息日</TableHead><TableHead>发放日</TableHead>
                    <TableHead className="text-right">每份分红（元）</TableHead><TableHead>状态</TableHead></TableRow></TableHeader>
                <TableBody>{data.dividends.map((row) => <TableRow key={row.exDate + row.recordDate}>
                    <TableCell>{formatDate(row.recordDate)}</TableCell><TableCell>{formatDate(row.exDate)}</TableCell>
                    <TableCell>{row.paymentDate ? formatDate(row.paymentDate) : '--'}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.cashPerShare.toLocaleString('zh-CN', {
                        minimumFractionDigits: 4, maximumFractionDigits: 8
                    })}</TableCell>
                    <TableCell><DividendBadge status={row.status} /></TableCell>
                </TableRow>)}</TableBody>
            </Table></div>}
    </HistoryNotice>
}

function SplitTable({ data, isPending, error, retry }: {
    data?: ReturnType<typeof useFundEvents>['data']
    isPending: boolean
    error?: string
    retry: () => void
}) {
    return <HistoryNotice data={data} isPending={isPending} error={error} retry={retry} title="份额折算记录暂不可用">
        {!data?.splits.length ? <EmptyState title="暂无份额折算记录" description="基金尚无可展示的份额折算记录。" />
            : <div className="overflow-x-auto"><Table>
                <TableHeader><TableRow><TableHead>折算日期</TableHead><TableHead>类型</TableHead>
                    <TableHead>折算比例</TableHead></TableRow></TableHeader>
                <TableBody>{data.splits.map((row) => <TableRow key={row.date + row.ratio}>
                    <TableCell>{formatDate(row.date)}</TableCell><TableCell>{row.kind}</TableCell>
                    <TableCell className="font-mono">{row.ratio}</TableCell>
                </TableRow>)}</TableBody>
            </Table></div>}
    </HistoryNotice>
}

function DividendBadge({ status }: { status: 'upcoming' | 'exDividend' | 'paid' }) {
    const config = {
        upcoming: { label: '待除息', className: 'border-amber-500/40 bg-amber-500/10 text-amber-600' },
        exDividend: { label: '已除息', className: 'border-sky-500/40 bg-sky-500/10 text-sky-600' },
        paid: { label: '已到发放日', className: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600' },
    }[status]
    return <Badge variant="outline" className={config.className}>{config.label}</Badge>
}
