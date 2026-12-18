import { useLayoutEffect } from 'react'
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, SearchX } from 'lucide-react'
import type { FundListQuery } from '@fundmanager/contracts'
import { useFundSearch } from '@/app/fund-search'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from '@/components/ui/empty'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useFundFilters, useFundList } from '@/queries/funds'
import type { LedgerSession } from '@/stores/session'
import { FundFilters } from './FundFilters'
import { FundTable } from './FundTable'

/** 查询条件跟随地址栏，列表与可选标签独立加载和重试。 */
export function FundsPage({ session }: { session: LedgerSession }) {
    const [query, update] = useFundSearch()
    const filters = useFundFilters(session)
    const list = useFundList(session, query)
    const total = list.data?.total ?? 0
    const pages = Math.ceil(total / query.pageSize)
    useLayoutEffect(() => {
        const top = window.history.state?.listScroll
        if (list.data && typeof top === 'number') {
            window.scrollTo(0, top)
            window.history.replaceState({ ...window.history.state, listScroll: undefined }, '')
        }
    }, [list.data])
    return (
        <Card className="min-w-0 gap-5 p-3 sm:p-6">
            <FundFilters query={query} options={filters.data} update={update}
                onRepeatSearch={() => { if (!list.isFetching) void list.refetch() }} />
            {filters.error && <ErrorNotice message={filters.error.message} onRetry={() => void filters.refetch()} />}
            {list.error && <ErrorNotice message={list.error.message} onRetry={() => void list.refetch()} />}
            {list.isPending && (
                <div role="status" aria-label="正在查询基金" className="grid gap-3">
                    {Array.from({ length: 6 }, (_, index) => <Skeleton className="h-12" key={index} />)}
                </div>
            )}
            {list.data && (list.data.items.length ? (
                <>
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-sm text-muted-foreground" aria-live="polite">
                            共 <strong className="text-foreground tabular-nums">{total.toLocaleString('zh-CN')}</strong> 只基金
                        </p>
                        <PageSize value={query.pageSize} update={update} />
                    </div>
                    <FundTable items={list.data.items} query={query} update={update} />
                    <nav aria-label="基金分页" className="flex items-center justify-center gap-2 sm:justify-end">
                        <Button variant="ghost" size="icon" aria-label="第一页" disabled={query.page === 1}
                            onClick={() => update({ page: 1 })}><ChevronFirst aria-hidden /></Button>
                        <Button variant="outline" size="icon" aria-label="上一页" disabled={query.page === 1}
                            onClick={() => update({ page: query.page - 1 })}><ChevronLeft aria-hidden /></Button>
                        <span className="px-2 text-sm tabular-nums">{query.page} / {pages}</span>
                        <Button variant="outline" size="icon" aria-label="下一页" disabled={query.page >= pages}
                            onClick={() => update({ page: query.page + 1 })}><ChevronRight aria-hidden /></Button>
                        <Button variant="ghost" size="icon" aria-label="最后一页" disabled={query.page >= pages}
                            onClick={() => update({ page: pages })}><ChevronLast aria-hidden /></Button>
                    </nav>
                </>
            ) : (
                <Empty>
                    <EmptyHeader>
                        <SearchX className="mb-2 text-muted-foreground" aria-hidden />
                        <EmptyTitle>{total ? '该页已无数据' : '未找到基金'}</EmptyTitle>
                        <EmptyDescription>{total ? '基金数量已变化' : '请调整关键词或筛选条件，或稍后刷新目录'}</EmptyDescription>
                    </EmptyHeader>
                    {total > 0 && <Button variant="outline" onClick={() => update({ page: 1 })}>返回第一页</Button>}
                </Empty>
            ))}
        </Card>
    )
}

function PageSize({ value, update }: { value: number; update: (patch: FundListQuery) => void }) {
    return (
        <Select value={value} onValueChange={(size) => {
            if (size === 20 || size === 50 || size === 100) update({ pageSize: size })
        }}>
            <SelectTrigger aria-label="每页条数"><SelectValue>{value} 条 / 页</SelectValue></SelectTrigger>
            <SelectContent>
                {[20, 50, 100].map((size) => <SelectItem key={size} value={size}>{size} 条 / 页</SelectItem>)}
            </SelectContent>
        </Select>
    )
}
