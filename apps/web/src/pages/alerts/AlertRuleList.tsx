import { useState } from 'react'
import { Bell, BellOff, Ellipsis, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import type { AlertFundSummary, AlertRuleResponse, CreateAlertRuleRequest } from '@fundmanager/contracts'
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { conditionLabels, frequencyLabels, pauseLabels } from '@/lib/alert-form'
import { useAlertActions } from '@/queries/alerts'
import { unitPrice } from '@/lib/format'
import type { LedgerSession } from '@/stores/session'
import { AlertBaselineDialog } from './AlertBaselineDialog'
import { AlertRuleDialog } from './AlertRuleDialog'

/** 同一基金的每档规则独立维护，停用开关和数据暂停原因分别展示。 */
export function AlertRuleList({ session, summary }: { session: LedgerSession; summary: AlertFundSummary }) {
    const actions = useAlertActions(session, summary.fundCode)
    const [editing, setEditing] = useState<AlertRuleResponse | 'new' | null>(null)
    const [deleting, setDeleting] = useState<AlertRuleResponse | null>(null)
    const [resetting, setResetting] = useState<AlertRuleResponse | null>(null)
    const [error, setError] = useState('')

    async function save(input: CreateAlertRuleRequest) {
        if (editing && editing !== 'new') {
            await actions.update(editing.id, { threshold: input.threshold, frequency: input.frequency })
        } else {
            await actions.create(input)
        }
    }

    async function toggle(rule: AlertRuleResponse, enabled: boolean) {
        setError('')
        try {
            await actions.update(rule.id, { enabled })
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '更新规则失败，请重试')
        }
    }

    async function remove() {
        if (!deleting) return
        setError('')
        try {
            await actions.remove(deleting.id)
            setDeleting(null)
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '删除规则失败，请重试')
        }
    }

    return (
        <section className="grid gap-4 rounded-xl border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Bell className="size-4 text-primary" aria-hidden="true" />
                    <h2 className="font-semibold">预警规则</h2>
                    <span className="text-sm text-muted-foreground">{summary.rules.length} 条</span>
                </div>
                <Button disabled={actions.pending || (!summary.intradaySupported && !summary.position)}
                    onClick={() => setEditing('new')}><Plus />添加预警</Button>
            </div>
            {error && !deleting && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {summary.rules.length === 0 ? (
                <div className="flex items-center justify-center gap-2 border-t pt-5 pb-1 text-muted-foreground">
                    <BellOff className="size-5" aria-hidden="true" />
                    <p className="text-sm">该基金尚未设置预警</p>
                </div>
            ) : (
                <div className="divide-y border-t">
                    {summary.rules.map((rule) => {
                        const relative = rule.condition === 'relativeDrop' || rule.condition === 'relativeRise'
                        const nav = rule.condition === 'navBelow' || rule.condition === 'navAbove'
                        return (
                            <div key={rule.id} className="flex items-center justify-between gap-2 py-3 last:pb-0">
                                <div className="min-w-0 flex-1 basis-48">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-medium">{conditionLabels[rule.condition]}</span>
                                        <span className="font-semibold tabular-nums">
                                            {nav ? unitPrice.format(rule.threshold) + ' 元' : rule.threshold + '%'}
                                        </span>
                                    </div>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        {frequencyLabels[rule.frequency]}
                                        {rule.enabled && rule.pauseReason ? ' · ' + pauseLabels[rule.pauseReason] : ''}
                                        {!rule.enabled ? ' · 已关闭' : ''}
                                    </p>
                                    {rule.baseline && <p className="mt-1 text-xs text-muted-foreground">
                                        锁定估值 {unitPrice.format(rule.baseline.nav)} ·{' '}
                                        {new Date(rule.baseline.estimatedAt).toLocaleString('zh-CN', {
                                            timeZone: 'Asia/Shanghai', hour12: false
                                        })}
                                    </p>}
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <Switch aria-label={conditionLabels[rule.condition] + '开关'} checked={rule.enabled}
                                        disabled={actions.pending || (rule.pauseReason === 'noPosition' && !rule.enabled)}
                                        onCheckedChange={(checked) => void toggle(rule, checked)} />
                                    <DropdownMenu>
                                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" disabled={actions.pending} />}
                                            aria-label={conditionLabels[rule.condition] + rule.threshold + ' 的更多操作'}>
                                            <Ellipsis aria-hidden />
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="min-w-36">
                                            <DropdownMenuItem onClick={() => setEditing(rule)}>
                                                <Pencil />编辑预警
                                            </DropdownMenuItem>
                                            {relative && <DropdownMenuItem onClick={() => setResetting(rule)}>
                                                <RotateCcw />重设基准
                                            </DropdownMenuItem>}
                                            <DropdownMenuItem variant="destructive" onClick={() => { setError(''); setDeleting(rule) }}>
                                                <Trash2 />删除预警
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}
            {editing && <AlertRuleDialog key={editing === 'new' ? 'new' : editing.id} summary={summary}
                rule={editing === 'new' ? undefined : editing} pending={actions.pending}
                onClose={() => setEditing(null)} onSave={save} />}
            {deleting && <AlertDialog open onOpenChange={(open) => { if (!open && !actions.pending) setDeleting(null) }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>删除这条预警？</AlertDialogTitle>
                        <AlertDialogDescription>
                            {conditionLabels[deleting.condition]} {deleting.threshold}
                            {deleting.condition.startsWith('nav') ? ' 元' : '%'}。其他档位将保留。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={actions.pending} onClick={() => setError('')}>取消</AlertDialogCancel>
                        <AlertDialogAction variant="destructive" disabled={actions.pending} onClick={() => void remove()}>
                            确认删除
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>}
            {resetting && <AlertBaselineDialog rule={resetting} open onOpenChange={(open) => { if (!open) setResetting(null) }}
                pending={actions.pending} canReset={summary.estimateStatus === 'available'}
                onConfirm={() => actions.update(resetting.id, { resetBaseline: true })} />}
        </section>
    )
}
