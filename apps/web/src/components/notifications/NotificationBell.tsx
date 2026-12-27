import { useState } from 'react'
import type { AlertNotification } from '@fundmanager/contracts'
import { Bell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Toaster } from '@/components/ui/sonner'
import { useAlertUnread, useReadAlertNotifications } from '@/queries/alert-notifications'
import { useAlertStream } from '@/queries/alert-stream'
import type { LedgerSession } from '@/stores/session'
import { NotificationList } from './NotificationList'
import { useNotificationToasts } from './useNotificationToasts'

/** 当前账本的全局消息入口，关闭抽屉后重新读取已读筛选结果。 */
export function NotificationBell({ session }: { session: LedgerSession }) {
    const [open, setOpen] = useState(false)
    const [selected, setSelected] = useState<AlertNotification | null>(null)
    const actions = useReadAlertNotifications(session)
    const openDetail = (item: AlertNotification | null) => {
        setSelected(item)
        setOpen(true)
        if (item && !item.readAt) actions.read(item.id)
    }
    const notify = useNotificationToasts(openDetail)
    const connected = useAlertStream(session, notify)
    const unread = useAlertUnread(session, connected)
    const count = unread.data?.unreadCount ?? 0
    return (
        <>
            <Toaster />
            <Sheet open={open} onOpenChange={(next) => {
                setOpen(next)
                if (!next) {
                    setSelected(null)
                    void actions.refresh()
                }
            }}>
                <SheetTrigger render={
                    <Button variant="outline" size="icon" className="relative"
                        aria-label={count ? `预警消息，${count} 条未读` : '预警消息'} />
                }>
                    <Bell aria-hidden="true" />
                    {count > 0 && (
                        <span aria-hidden="true" className={
                            'absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-primary px-1 ' +
                            'text-center text-[10px] leading-4 font-semibold text-primary-foreground'
                        }>
                            {count > 99 ? '99+' : count}
                        </span>
                    )}
                </SheetTrigger>
                <SheetContent className="max-w-md gap-0 p-0">
                    <SheetHeader className="border-b p-5 pr-12">
                        <SheetTitle className="text-lg font-semibold">预警消息</SheetTitle>
                        <SheetDescription>查看触发记录和计算依据</SheetDescription>
                    </SheetHeader>
                    <NotificationList key={`${open}-${selected?.id ?? ''}`} session={session} open={open}
                        connected={connected} selected={selected} actions={actions} unreadCount={count} onNavigate={() => {
                            setOpen(false)
                            setSelected(null)
                            void actions.refresh()
                        }} />
                </SheetContent>
            </Sheet>
        </>
    )
}
