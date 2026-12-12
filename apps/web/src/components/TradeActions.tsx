import { Alert } from '@/components/ui/alert'
import {
    AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription,
    AlertDialogFooter, AlertDialogAction, AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import type { CreateTradeRequest, TradeListItem, TradeResponse } from '@fundmanager/contracts'
import { useState, type FormEvent } from 'react'
import { CircleAlert, History, Pencil, Trash2 } from 'lucide-react'
import type { ApiFailure } from '@/api/client'
import { IconButton } from '@/components/ui/icon-button'
import { Button } from '@/components/ui/button'
import {
    Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle
} from '@/components/ui/dialog'
import { TradeFieldInputs } from '@/components/TradeForm'
import { validateTradeDraft, type TradeDraft } from '@/lib/trade-form'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { displayedFundName, formatDate, formatMoney, formatQuantity, tradeTypeLabel } from '@/lib/format'
import { useReviseTrade, useTradeRevisions } from '@/queries/reconciliation'

/** 修正或作废账本交易，并查看该交易的变更记录。 */
export function TradeActions({ trade }: { trade: TradeListItem }) {
    const [action, setAction] = useState<{ trade: TradeListItem; mode: 'edit' | 'void' | 'history' } | null>(null)

    return (
        <>
            <div className="flex gap-1">
                {!trade.voided ? (
                    <IconButton
                        aria-label={`修正${tradeTypeLabel(trade.type)}`}
                        onClick={() => setAction({ trade, mode: 'edit' })}>
                        <Pencil aria-hidden="true" size={15} />
                    </IconButton>
                ) : null}
                {!trade.voided ? (
                    <IconButton
                        className="hover:bg-destructive/10 hover:text-destructive focus-visible:text-destructive"
                        aria-label={`作废${tradeTypeLabel(trade.type)}`}
                        onClick={() => setAction({ trade, mode: 'void' })}>
                        <Trash2 aria-hidden="true" size={15} />
                    </IconButton>
                ) : null}
                <IconButton
                    aria-label="查看修改记录" onClick={() => setAction({ trade, mode: 'history' })}>
                    <History aria-hidden="true" size={15} />
                </IconButton>
            </div>
            {action && <TradeActionDialog {...action} close={() => setAction(null)} />}
        </>
    )
}

// 只为当前操作挂载弹窗和查询，保留打开时的交易版本。
function TradeActionDialog({ trade, mode, close }: {
    trade: TradeListItem

    mode: 'edit' | 'void' | 'history'

    close: () => void
}) {
    const [error, setError] = useState('')
    const revise = useReviseTrade()
    const history = useTradeRevisions(trade.id, mode === 'history')
    const busy = revise.isPending

    async function submit(input: CreateTradeRequest | null) {
        setError('')
        try {
            await revise.mutateAsync({ trade, input })
            close()
        } catch (failure) {
            setError((failure as ApiFailure).message || '保存交易修正失败。')
        }
    }

    if (mode === 'void') {
        return (
            <AlertDialog open onOpenChange={(next) => { if (!next && !busy) close() }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>作废{tradeTypeLabel(trade.type)}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {formatDate(trade.date)} · {displayedFundName(trade)}。作废后仍可查到原记录，份额和盈亏将重新计算。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {tradeDetails(trade)}
                    {error ? <Alert variant="destructive" className="form-error">{error}</Alert> : null}
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
                        <AlertDialogAction type="button" variant="destructive" disabled={busy}
                            onClick={() => void submit(null)}>{busy ? '正在作废…' : '确认作废'}</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        )
    }

    return (
        <Dialog open onOpenChange={(next) => { if (!next && !busy) close() }}>
            {mode === 'edit' ? (
                <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md" showCloseButton={false}>
                    <DialogHeader>
                        <DialogTitle>修正{tradeTypeLabel(trade.type)}</DialogTitle>
                        <DialogDescription>{displayedFundName(trade)} · {trade.fundCode}</DialogDescription>
                    </DialogHeader>
                    {error ? <Alert variant="destructive" className="form-error">
                        <CircleAlert aria-hidden="true" size={16} />{error}
                    </Alert> : null}
                    <EditTradeForm key={trade.version ?? trade.id}
                        trade={trade} submitting={busy} onSubmit={submit} />
                </DialogContent>
            ) : (
                <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>交易修改记录</DialogTitle>
                        <DialogDescription>{displayedFundName(trade)} · {formatDate(trade.date)}</DialogDescription>
                    </DialogHeader>
                    {history.isPending ? <p className="text-sm text-muted-foreground">正在读取修改记录…</p>
                        : history.error ? <Alert variant="destructive" className="form-error">{history.error.message}</Alert>
                            : history.data?.length ? (
                                <div className="max-h-96 overflow-auto">
                                    <Table>
                                        <TableHeader><TableRow>
                                            <TableHead>操作时间</TableHead><TableHead>操作</TableHead>
                                            <TableHead>修正前</TableHead><TableHead>修正后</TableHead>
                                        </TableRow></TableHeader>
                                        <TableBody>{history.data.map((revision) => (
                                            <TableRow key={revision.after.version}>
                                                <TableCell>{new Date(revision.createdAt).toLocaleString('zh-CN')}</TableCell>
                                                <TableCell>{revision.action === 'void' ? '作废' : '修正'}</TableCell>
                                                <TableCell>{tradeDetails(revision.before)}</TableCell>
                                                <TableCell>{tradeDetails(revision.after)}</TableCell>
                                            </TableRow>
                                        ))}</TableBody>
                                    </Table>
                                </div>
                            ) : <p className="text-sm text-muted-foreground">暂无修改记录</p>}
                    <DialogFooter><DialogClose render={<Button type="button" variant="outline" />}>关闭</DialogClose></DialogFooter>
                </DialogContent>
            )}
        </Dialog>
    )
}

function tradeDetails(trade: TradeResponse) {
    if (trade.voided) return '已作废'
    const rows: [string, string][] = [
        ['日期', formatDate(trade.date)],
        ['类型', tradeTypeLabel(trade.type)],
    ]
    if (trade.type !== 'cash_dividend') rows.push(['份额', `${formatQuantity(trade.shares)} 份`])
    if (trade.type === 'buy' || trade.type === 'sell') {
        rows.push(['净值', trade.nav.toFixed(8)], ['手续费', formatMoney(trade.fee)])
    }
    if (trade.type === 'cash_dividend' || trade.type === 'dividend_reinvestment') {
        rows.push(['分红金额', formatMoney(trade.dividendAmount)])
    }
    rows.push(['现金流', formatMoney(trade.cashAmount)])
    return <div className="space-y-0.5">{rows.map(([label, value]) => (
        <p key={label} className="whitespace-nowrap text-xs">{label} {value}</p>
    ))}</div>
}

function EditTradeForm({ trade, submitting, onSubmit }: {
    trade: TradeListItem

    submitting: boolean

    onSubmit: (input: CreateTradeRequest) => Promise<void>
}) {
    const [draft, setDraft] = useState<TradeDraft>(() => ({
        fundCode: trade.fundCode,
        fundName: trade.fundName,
        date: trade.date,
        shares: String(trade.shares ?? ''),
        nav: trade.nav === undefined ? '' : trade.nav.toFixed(8),
        fee: String(trade.fee ?? 0),
        dividendAmount: String(trade.dividendAmount ?? ''),
    }))
    const [error, setError] = useState('')

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const result = validateTradeDraft(draft, trade.type)
        setError(result.error)
        if (result.trade) await onSubmit(result.trade)
    }

    return (
        <form className="space-y-4" onSubmit={submit}>
            <fieldset disabled={submitting} className="grid gap-3 sm:grid-cols-2">
                <TradeFieldInputs fields={draft} type={trade.type}
                    onChange={(field, value) => setDraft((current) => ({ ...current, [field]: value }))} />
            </fieldset>
            {error && <Alert variant="destructive" className="form-error">{error}</Alert>}
            <DialogFooter>
                <DialogClose render={<Button type="button" variant="outline" disabled={submitting} />}>取消</DialogClose>
                <Button type="submit" disabled={submitting}>{submitting ? '正在保存…' : '保存修正'}</Button>
            </DialogFooter>
        </form>
    )
}
