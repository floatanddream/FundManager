import { useCallback, useEffect, useRef } from 'react'
import type { AlertNotification } from '@fundmanager/contracts'
import { toast } from 'sonner'
import { conditionLabels } from '@/lib/alert-form'
import { unitPrice } from '@/lib/format'

/** 将短时间内触发的消息合并，关闭提示不会修改账本已读状态。 */
export function useNotificationToasts(onDetail: (item: AlertNotification | null) => void) {
    const pending = useRef<AlertNotification[]>([])
    const active = useRef<Map<string, AlertNotification[]>>(new Map())
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

    const show = useCallback((id: string, items: AlertNotification[]) => {
        const first = items[0]
        const nav = first.condition === 'navBelow' || first.condition === 'navAbove'
        const value = nav ? unitPrice.format(first.actualValue) : `${Math.abs(first.actualValue).toFixed(2)}%`
        toast(items.length > 1 ? `${items.length} 条预警已触发` : `${first.fundName} · ${conditionLabels[first.condition]}`, {
            id,
            description: items.length > 1 ? `包括 ${first.fundName} 等基金的预警` : `${first.fundCode} · ${value}`,
            action: { label: items.length > 1 ? '查看消息' : '查看详情', onClick: () => onDetail(items.length > 1 ? null : first) },
            onDismiss: () => { active.current.delete(id) },
            onAutoClose: () => { active.current.delete(id) },
        })
    }, [onDetail])

    const notify = useCallback((item: AlertNotification) => {
        pending.current.push(item)
        if (timer.current !== null) return
        timer.current = setTimeout(() => {
            const items = pending.current.splice(0)
            timer.current = null
            if (!items.length) return
            if (active.current.size >= 3) {
                const last = Array.from(active.current.entries()).at(-1)!
                const merged = [...last[1], ...items]
                active.current.set(last[0], merged)
                show(last[0], merged)
                return
            }
            const id = `alert-${items[0].id}`
            active.current.set(id, items)
            show(id, items)
        }, 350)
    }, [show])

    useEffect(() => () => {
        if (timer.current !== null) clearTimeout(timer.current)
        timer.current = null
        pending.current = []
        for (const id of active.current.keys()) toast.dismiss(id)
        active.current.clear()
    }, [])

    return notify
}
