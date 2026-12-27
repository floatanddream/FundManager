import { useEffect, useRef, useState } from 'react'
import type { AlertNotification } from '@fundmanager/contracts'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAlertHistory, useReadAlertNotifications } from '@/queries/alert-notifications'
import type { LedgerSession } from '@/stores/session'
import { NotificationItem } from './NotificationItem'

/** 按基金和已读状态筛选消息，保留已展开的未读项供查看。 */
export function NotificationList({ session, open, connected, selected, actions, unreadCount, onNavigate }: {
    session: LedgerSession

    open: boolean

    connected: boolean

    selected: AlertNotification | null

    actions: ReturnType<typeof useReadAlertNotifications>

    unreadCount: number

    onNavigate: () => void
}) {
    const [unreadOnly, setUnreadOnly] = useState(false)
    const [input, setInput] = useState('')
    const [fundCode, setFundCode] = useState('')
    const [expanded, setExpanded] = useState<AlertNotification | null>(selected)
    const [focused, setFocused] = useState<AlertNotification | null>(selected)
    const selectedElement = useRef<HTMLDivElement>(null)
    const history = useAlertHistory(session, fundCode, unreadOnly, open, connected)
    const fetched = history.data?.pages.flatMap((page) => page.items) ?? []
    useEffect(() => {
        if (!open || !focused) return
        const frame = requestAnimationFrame(() => selectedElement.current?.scrollIntoView({ block: 'nearest' }))
        return () => cancelAnimationFrame(frame)
    }, [open, focused])
    const withFocused = focused && !fetched.some((item) => item.id === focused.id) ? [...fetched, focused] : fetched
    // 未读分页重新查询后仅临时保留正在阅读的一条，收起即移出。
    const items = unreadOnly && expanded && !withFocused.some((item) => item.id === expanded.id)
        ? [...withFocused, expanded]
            .sort((a, b) => b.triggeredAt.localeCompare(a.triggeredAt) || b.id.localeCompare(a.id))
        : withFocused
    const invalid = /\D/.test(input) || input.length > 6
    const incomplete = input.length > 0 && input.length < 6
    return (
        <>
            <div className="flex flex-col gap-3 border-b p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Tabs value={unreadOnly ? 'unread' : 'all'} onValueChange={(value) => {
                        setUnreadOnly(value === 'unread')
                        setExpanded(null)
                        setFocused(null)
                    }}>
                        <TabsList>
                            <TabsTrigger value="all">全部</TabsTrigger>
                            <TabsTrigger value="unread">未读 {unreadCount || ''}</TabsTrigger>
                        </TabsList>
                    </Tabs>
                    <Button variant="ghost" size="sm" disabled={!unreadCount || actions.pending} onClick={() => {
                        actions.readAll()
                        setExpanded(null)
                        setFocused(null)
                    }}>
                        {fundCode ? '全账本标记已读' : '全部已读'}
                    </Button>
                </div>
                <form className="flex gap-2" onSubmit={(event) => {
                    event.preventDefault()
                    if (invalid || incomplete) return
                    setFundCode(input)
                    setExpanded(null)
                    setFocused(null)
                }}>
                    <Input aria-label="按基金代码筛选" placeholder="输入六位基金代码" inputMode="numeric" value={input}
                        aria-invalid={invalid} onChange={(event) => setInput(event.target.value.trim())} />
                    <Button type="submit" variant="outline" size="icon" disabled={invalid || incomplete} aria-label="筛选基金">
                        <Search aria-hidden="true" />
                    </Button>
                    {fundCode && <Button type="button" variant="ghost" size="sm" onClick={() => {
                        setInput('')
                        setFundCode('')
                        setExpanded(null)
                        setFocused(null)
                    }}>清除</Button>}
                </form>
                {invalid && <p className="text-xs text-destructive">请输入六位基金代码</p>}
                {actions.error && <p role="alert" className="text-sm text-destructive">{actions.error.message}</p>}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
                {history.isPending && <p className="text-sm text-muted-foreground">正在读取预警消息</p>}
                {history.isError && (
                    <div role="alert" className="flex flex-col items-start gap-2 text-sm text-destructive">
                        {history.error.message}
                        <Button variant="outline" size="sm" onClick={() => void history.refetch()}>重试</Button>
                    </div>
                )}
                {!history.isPending && !history.isError && items.length === 0 && (
                    <p className="py-12 text-center text-sm text-muted-foreground">{unreadOnly ? '暂无未读消息' : '暂无预警消息'}</p>
                )}
                <div className="flex flex-col gap-2">
                    {items.map((item) => (
                        <div key={item.id} ref={focused?.id === item.id ? selectedElement : undefined}>
                            <NotificationItem item={item} expanded={expanded?.id === item.id} onNavigate={onNavigate}
                                onToggle={() => {
                                    const next = expanded?.id === item.id ? null : item
                                    setExpanded(next)
                                    if (next && !item.readAt) actions.read(item.id)
                                }} />
                        </div>
                    ))}
                </div>
                {history.hasNextPage && (
                    <Button className="mt-4 w-full" variant="outline" disabled={history.isFetching || actions.pending}
                        onClick={() => void history.fetchNextPage()}>
                        {history.isFetchingNextPage ? '正在加载' : '加载更多'}
                    </Button>
                )}
            </div>
        </>
    )
}
