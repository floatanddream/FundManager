import { useState } from 'react'
import type { AlertRuleResponse } from '@fundmanager/contracts'
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from '@/components/ui/alert-dialog'

/** 主动重设才替换相对规则的基准，失败时保留确认窗口。 */
export function AlertBaselineDialog({ rule, open, onOpenChange, onConfirm, pending, canReset }: {
    rule: AlertRuleResponse
    open: boolean
    onOpenChange: (open: boolean) => void
    onConfirm: () => Promise<void>
    pending: boolean
    canReset: boolean
}) {
    const [error, setError] = useState('')

    async function confirm() {
        setError('')
        try {
            await onConfirm()
            onOpenChange(false)
        } catch (error) {
            setError(error instanceof Error ? error.message : '重设基准失败，请重试')
        }
    }

    return (
        <AlertDialog open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next) }}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>重设相对预警基准？</AlertDialogTitle>
                    <AlertDialogDescription>
                        将使用当前有效估值作为新的涨跌幅基准。原基准为 {rule.baseline?.nav.toFixed(4) ?? '—'}。
                    </AlertDialogDescription>
                </AlertDialogHeader>
                {!canReset && <p className="text-sm text-muted-foreground">当前没有可用估值，请先更新估值。</p>}
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={pending}>取消</AlertDialogCancel>
                    <AlertDialogAction disabled={pending || !canReset} onClick={() => void confirm()}>确认重设</AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
