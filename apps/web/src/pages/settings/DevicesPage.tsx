import { useState } from 'react'
import type { AuthDevice } from '@fundmanager/contracts'
import { MonitorSmartphone, Smartphone } from 'lucide-react'
import {
    AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
    AlertDialogHeader, AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useDevices, useLogoutAll, useRevokeDevice } from '@/queries/auth'

const dateTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short', hour12: false })

/** 设备时间按当前浏览器时区展示。 */
function formatTime(value: string) {
    return dateTime.format(new Date(value))
}

/** 登录设备按当前设备优先展示，撤销前确认影响范围。 */
export function DevicesPage() {
    const devices = useDevices()
    const revoke = useRevokeDevice()
    const logoutAll = useLogoutAll()
    const [target, setTarget] = useState<AuthDevice | 'all' | null>(null)
    const [error, setError] = useState('')
    const busy = revoke.isPending || logoutAll.isPending

    async function confirm() {
        if (!target || busy) return
        setError('')
        try {
            if (target === 'all') await logoutAll.mutateAsync()
            else await revoke.mutateAsync(target.id)
            setTarget(null)
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : '退出设备失败')
        }
    }

    return (
        <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2"><MonitorSmartphone aria-hidden="true" size={18} />登录设备</CardTitle>
                <Button variant="outline" disabled={busy || !devices.data?.length} onClick={() => { setError(''); setTarget('all') }}>
                    退出全部设备
                </Button>
            </CardHeader>
            <CardContent>
                {devices.isPending ? <p role="status" className="text-sm text-muted-foreground">正在加载登录设备…</p>
                    : devices.isError ? (
                        <div role="alert" className="space-y-2">
                            <p className="text-sm text-destructive">{devices.error.message}</p>
                            <Button variant="outline" onClick={() => void devices.refetch()}>重试</Button>
                        </div>
                    ) : !devices.data?.length ? <p className="text-sm text-muted-foreground">暂无登录设备</p> : (
                        <ul className="divide-y divide-border">
                            {[...devices.data].sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent)).map((device) => (
                                <li key={device.id} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
                                    <div className="rounded-lg bg-muted p-2 text-muted-foreground">
                                        {device.clientType === 'app' ? <Smartphone aria-hidden="true" size={18} />
                                            : <MonitorSmartphone aria-hidden="true" size={18} />}
                                    </div>
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-medium">{device.deviceName}</span>
                                            {device.isCurrent && <Badge variant="secondary">当前设备</Badge>}
                                        </div>
                                        <p className="text-sm text-muted-foreground">登录 {formatTime(device.createdAt)}</p>
                                        <p className="text-sm text-muted-foreground">最近活动 {formatTime(device.lastSeenAt)}</p>
                                        <p className="text-sm text-muted-foreground">到期 {formatTime(device.expiresAt)}</p>
                                    </div>
                                    {!device.isCurrent && <Button variant="outline" size="sm" onClick={() => {
                                        setError('')
                                        setTarget(device)
                                    }}>退出设备</Button>}
                                </li>
                            ))}
                        </ul>
                    )}
            </CardContent>
            <AlertDialog open={target !== null} onOpenChange={(open) => { if (!open && !busy) setTarget(null) }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{target === 'all' ? '退出全部设备？' : '退出该设备？'}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {target === 'all' ? '当前设备和其他设备都需要重新登录。' : '该设备将失去访问账本的权限，需要重新登录。'}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
                        <Button variant="destructive" disabled={busy} onClick={() => void confirm()}>
                            {busy ? '退出中…' : '确认退出'}
                        </Button>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Card>
    )
}
