import { useState } from 'react'
import { Bookmark, Search, Wallet, X } from 'lucide-react'
import type { AlertRuleResponse, PositionResponse } from '@fundmanager/contracts'
import { useAlertSearch } from '@/queries/alerts'
import { navigate } from '@/app/routes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { displayedFundName } from '@/lib/format'
import type { LedgerSession } from '@/stores/session'

interface SelectorProps {
    session: LedgerSession    //当前账本会话(必填)

    fundCode?: string    //当前选中的基金(非必填)

    positions: PositionResponse[]    //当前账本持仓(必填)

    rules?: AlertRuleResponse[]    //未加载时不展示数量(非必填)

    onSelect: () => void    //选中后收起移动端弹窗(必填)
}

/** 搜索全市场，清空关键词后恢复之前选择的持仓或预警列表。 */
export function AlertFundSelector({ session, fundCode, positions, rules, onSelect }: SelectorProps) {
    const [tab, setTab] = useState(positions.length ? 'held' : 'saved')
    const [draft, setDraft] = useState('')
    const [keyword, setKeyword] = useState('')
    const [page, setPage] = useState(1)
    const search = useAlertSearch(session, keyword, page, Boolean(keyword))
    const saved = new Map<string, { fundCode: string; fundName: string; count: number }>()
    for (const rule of rules ?? []) {
        const { fundCode, fundName } = rule
        saved.set(fundCode, { fundCode, fundName, count: (saved.get(fundCode)?.count ?? 0) + 1 })
    }
    const held = positions.map((position) => ({ fundCode: position.fundCode, fundName: displayedFundName(position) }))
    const items = keyword ? search.data?.items ?? [] : tab === 'held' ? held : [...saved.values()]

    function clearSearch() {
        setDraft('')
        setKeyword('')
        setPage(1)
    }

    const list = (
        <div key={keyword + page} className="max-h-[48dvh] min-w-0 space-y-1 overflow-y-auto lg:max-h-[60dvh]">
            {items.map((item) => (
                <Button key={item.fundCode} variant="ghost" aria-pressed={item.fundCode === fundCode}
                    className={'relative h-auto w-full justify-between gap-2 rounded-lg px-3 py-3 text-left ' +
                        'aria-pressed:bg-primary/10 aria-pressed:text-primary'}
                    onClick={() => {
                        navigate({ page: 'alerts', fundCode: item.fundCode })
                        onSelect()
                    }}>
                    {item.fundCode === fundCode && <span className="absolute inset-y-3 left-0 w-0.5 rounded-full bg-primary" />}
                    <span className="grid min-w-0 gap-1">
                        <span className="whitespace-normal break-words text-sm leading-snug">{item.fundName ?? item.fundCode}</span>
                        <span className="text-xs font-normal tabular-nums text-muted-foreground">{item.fundCode}</span>
                    </span>
                    {rules && <span className="shrink-0 text-xs font-normal text-muted-foreground">
                        {saved.get(item.fundCode)?.count ?? 0} 条
                    </span>}
                </Button>
            ))}
            {!items.length && <p className="px-2 py-5 text-center text-sm text-muted-foreground">
                {keyword ? '未找到匹配的基金' : tab === 'held' ? '没有持仓，可搜索基金' : '尚未设置预警'}
            </p>}
        </div>
    )

    return (
        <>
            <form className="relative" role="search" onSubmit={(event) => {
                event.preventDefault()
                const next = draft.trim()
                if (next && next === keyword && page === 1) void search.refetch()
                setKeyword(next)
                setPage(1)
            }}>
                <Input aria-label="搜索预警基金" className="h-10 pr-16" value={draft} placeholder="基金名称或代码"
                    maxLength={100} onChange={(event) => event.target.value ? setDraft(event.target.value) : clearSearch()} />
                <div className="absolute inset-y-0 right-1 flex items-center">
                    {draft && <Button type="button" size="icon-sm" variant="ghost" aria-label="清空搜索"
                        onClick={clearSearch}><X aria-hidden /></Button>}
                    <Button type="submit" size="icon-sm" variant="ghost" aria-label="搜索"><Search aria-hidden /></Button>
                </div>
            </form>
            {keyword ? (
                <>
                    <div className="flex items-center justify-between text-sm">
                        搜索结果
                        <Button size="sm" variant="ghost" onClick={clearSearch}>返回列表</Button>
                    </div>
                    {search.isPending ? <p role="status" className="text-sm">正在搜索…</p>
                        : search.error ? <Button variant="outline" onClick={() => void search.refetch()}>搜索失败，点击重试</Button>
                            : list}
                    {search.data && search.data.total > search.data.pageSize && (
                        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                            <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>上一页</Button>
                            {page} / {Math.ceil(search.data.total / search.data.pageSize)}
                            <Button variant="outline" size="sm" disabled={page * search.data.pageSize >= search.data.total}
                                onClick={() => setPage(page + 1)}>下一页</Button>
                        </div>
                    )}
                </>
            ) : (
                <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
                    <TabsList aria-label="选择预警基金" className="w-full">
                        <TabsTrigger value="held"><Wallet aria-hidden />我的持仓</TabsTrigger>
                        <TabsTrigger value="saved"><Bookmark aria-hidden />已设预警</TabsTrigger>
                    </TabsList>
                    <TabsContent value={tab}>{list}</TabsContent>
                </Tabs>
            )}
        </>
    )
}
