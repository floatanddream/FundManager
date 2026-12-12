import { Alert } from '@/components/ui/alert'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import type { TradeListItem } from '@fundmanager/contracts'
import { useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { TradeActions } from '@/components/TradeActions'
import { formatDate, formatMoney, formatQuantity, tradeTypeLabel } from '@/lib/format'
import { isValidDecimal } from '@/lib/trade-form'
import { useReconciliation } from '@/queries/reconciliation'

/** 对比平台当前份额和成本，并按交易顺序定位账本差额。 */
export function ReconciliationDialog({ fundCode }: { fundCode: string }) {
    const [open, setOpen] = useState(false)
    const [platformShares, setPlatformShares] = useState('')
    const [platformCost, setPlatformCost] = useState('')
    const result = useReconciliation(fundCode, open)

    const latest = result.data?.at(-1)
    const shares = latest?.shares
    const cost = latest?.cost
    const hasPlatformShares = isValidValue(platformShares, 6)
    const hasPlatformCost = isValidValue(platformCost, 2)
    const sharesDifference = hasPlatformShares ? Number(platformShares) - (shares ?? 0) : null
    const costDifference = hasPlatformCost ? Number(platformCost) - (cost ?? 0) : null
    const platformUnitCost = hasPlatformShares && hasPlatformCost && Number(platformShares) > 0
        ? Number(platformCost) / Number(platformShares)
        : null
    const ledgerUnitCost = shares && cost !== undefined && shares > 0 ? cost / shares : null
    const unitCost = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 4, maximumFractionDigits: 8 })

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger render={<Button variant="outline" />}>
                <ClipboardCheck aria-hidden="true" size={16} />对账
            </DialogTrigger>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-5xl">
                <DialogHeader>
                    <DialogTitle>基金持仓对账 · {fundCode}</DialogTitle>
                    <DialogDescription>输入销售平台显示的当前份额或持仓成本，可只核对其中一项。差额为平台值减去账本值，成本口径不同也可能产生差额。</DialogDescription>
                </DialogHeader>
                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="form-field">
                        <Label htmlFor="platform-shares">平台持有份额</Label>
                        <Input id="platform-shares" type="number" min="0" step="0.000001"
                            value={platformShares} onChange={(event) => setPlatformShares(event.target.value)}
                            placeholder="可留空" />
                        {platformShares && !hasPlatformShares && <span role="alert">份额不能为负，最多保留六位小数</span>}
                    </div>
                    <div className="form-field">
                        <Label htmlFor="platform-cost">平台持仓总成本（元）</Label>
                        <Input id="platform-cost" type="number" min="0" step="0.01"
                            value={platformCost} onChange={(event) => setPlatformCost(event.target.value)}
                            placeholder="可留空" />
                        {platformCost && !hasPlatformCost && <span role="alert">成本不能为负，最多保留两位小数</span>}
                    </div>
                </div>
                {!result.isPending && !result.error && latest ? <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-3">
                    <Comparison label="持有份额" ledger={formatQuantity(shares ?? 0)}
                        platform={hasPlatformShares ? formatQuantity(Number(platformShares)) : '未填写'}
                        difference={sharesDifference === null ? '—' : signedQuantity(sharesDifference)} />
                    <Comparison label="持仓成本" ledger={formatMoney(cost ?? 0)}
                        platform={hasPlatformCost ? formatMoney(Number(platformCost)) : '未填写'}
                        difference={costDifference === null ? '—' : signedMoney(costDifference)} />
                    <Comparison label="单位成本" ledger={ledgerUnitCost === null ? '—' : unitCost.format(ledgerUnitCost)}
                        platform={platformUnitCost === null ? '—' : unitCost.format(platformUnitCost)}
                        difference={ledgerUnitCost === null || platformUnitCost === null
                            ? '—'
                            : signedUnitCost(platformUnitCost - ledgerUnitCost, unitCost)} />
                </div> : null}
                {result.isPending ? <div className="loading-state"><Spinner />正在读取交易…</div>
                    : result.error ? <Alert variant="destructive" className="form-error">{result.error.message}</Alert>
                        : result.data?.length ? (
                            <div className="table-container max-h-96 overflow-auto">
                                <Table>
                                    <TableHeader><TableRow>
                                        <TableHead>日期</TableHead><TableHead>类型</TableHead>
                                        <TableHead className="numeric-cell">份额变化</TableHead>
                                        <TableHead className="numeric-cell">剩余份额</TableHead>
                                        <TableHead className="numeric-cell">剩余成本</TableHead>
                                        <TableHead>修正</TableHead>
                                    </TableRow></TableHeader>
                                    <TableBody>{result.data.map((row) => (
                                        <TableRow key={row.trade.id} data-state={row.trade.voided ? 'voided' : undefined}>
                                            <TableCell>{formatDate(row.trade.date)}</TableCell>
                                            <TableCell>
                                                {row.trade.voided ? '已作废' : tradeTypeLabel(row.trade.type)}
                                            </TableCell>
                                            <TableCell className="numeric-cell">
                                                {row.trade.voided ? '—' : signedQuantity(shareChange(row.trade))}
                                            </TableCell>
                                            <TableCell className="numeric-cell">{formatQuantity(row.shares)}</TableCell>
                                            <TableCell className="numeric-cell">{formatMoney(row.cost)}</TableCell>
                                            <TableCell><TradeActions trade={row.trade} /></TableCell>
                                        </TableRow>
                                    ))}</TableBody>
                                </Table>
                            </div>
                        ) : <p className="text-sm text-muted-foreground">该基金还没有可对账的交易记录。</p>}
                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setOpen(false)}>关闭</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

function Comparison({ label, ledger, platform, difference }: {
    label: string
    ledger: string
    platform: string
    difference: string
}) {
    return (
        <div className="space-y-1">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-sm">账本 {ledger}</p>
            <p className="text-sm">平台 {platform}</p>
            <p className="text-sm font-semibold">差额 {difference}</p>
        </div>
    )
}

function shareChange(trade: TradeListItem) {
    if (trade.type === 'buy' || trade.type === 'dividend_reinvestment') return trade.shares
    if (trade.type === 'sell') return -trade.shares
    return 0
}

function signedQuantity(value: number) {
    return `${value > 0 ? '+' : ''}${formatQuantity(value)}`
}

function signedMoney(value: number) {
    return `${value > 0 ? '+' : ''}${formatMoney(value)}`
}

function signedUnitCost(value: number, formatter: Intl.NumberFormat) {
    return `${value > 0 ? '+' : ''}${formatter.format(value)}`
}

function isValidValue(value: string, decimalPlaces: number) {
    return isValidDecimal(value, decimalPlaces) && Number.isFinite(Number(value))
}
