import { useState } from 'react'
import { BadgeCheck } from 'lucide-react'
import type { TradeListItem, TradeOrderResponse } from '@fundmanager/contracts'
import { TradeForm, type RecordTrade } from '@/components/TradeForm'
import { EmptyState } from '@/components/EmptyState'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { TradeRecordCells } from '@/components/TradeRecordCells'
import { TradeOrders, type ConfirmOrder, type CreateOrder, type UpdateOrder } from '@/components/trade-orders'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { displayedFundName, formatDate } from '@/lib/format'
import { LedgerFilters } from '@/components/LedgerFilters'
import { TradeActions } from '@/components/TradeActions'
import { emptyLedgerFilters, filterTrades, tradeStatuses, tradeStatusLabel, type LedgerFilterState } from '@/lib/ledger-filters'

/** 切离账本页时隐藏录入表单，保持它挂载以保留未提交的草稿。 */
export function LedgerPage({
    trades, tradeOrders, loading, hidden, submitting, onRecordTrade,
    onCreateOrder, onConfirmOrder, onCancelOrder, onSettleOrder, orderSubmitting,
}: {
    trades: TradeListItem[]
    tradeOrders: TradeOrderResponse[]

    loading: boolean

    hidden: boolean

    submitting: boolean

    onRecordTrade: RecordTrade
    onCreateOrder: CreateOrder
    onConfirmOrder: ConfirmOrder
    onCancelOrder: UpdateOrder
    onSettleOrder: UpdateOrder
    orderSubmitting: boolean
}) {
    const [entryMode, setEntryMode] = useState<'confirmed' | 'order'>('confirmed')
    const [filters, setFilters] = useState<LedgerFilterState>(emptyLedgerFilters)

    return (
        <div hidden={hidden}>
            <div className="ledger-layout">
                <RadioGroup disabled={submitting || orderSubmitting} aria-label="交易录入方式" value={entryMode} className="trade-segment"
                    onValueChange={(value) => {
                        if (value === 'confirmed' || value === 'order') setEntryMode(value)
                    }}>
                    <label className={'trade-option ' + (entryMode === 'confirmed' ? 'selected' : '')}>
                        <RadioGroupItem value="confirmed" /><span>已确认交易</span>
                    </label>
                    <label className={'trade-option ' + (entryMode === 'order' ? 'selected' : '')}>
                        <RadioGroupItem value="order" /><span>待确认申请</span>
                    </label>
                </RadioGroup>
                <Card className={entryMode === 'confirmed' ? 'panel-card trade-form-panel' : 'hidden'}>
                    <CardHeader className="panel-header">
                        <div>
                            <CardTitle>记录已确认交易</CardTitle>
                            <p>按销售平台的确认单填写申购、赎回或分红信息</p>
                        </div>
                        <div className="confirmed-badge"><BadgeCheck aria-hidden="true" size={15} />已确认</div>
                    </CardHeader>
                    <CardContent>
                        <TradeForm submitting={submitting} onRecordTrade={onRecordTrade} />
                    </CardContent>
                </Card>

                {!hidden ? <LedgerFilters value={filters} onChange={setFilters} /> : null}
                <TradeOrders
                    orders={tradeOrders}
                    trades={trades}
                    filters={filters}
                    showForm={entryMode === 'order'}
                    loading={loading}
                    submitting={orderSubmitting}
                    onCreate={onCreateOrder}
                    onConfirm={onConfirmOrder}
                    onCancel={onCancelOrder}
                    onSettle={onSettleOrder}
                />
                {hidden ? null : <LedgerRecords trades={trades} tradeOrders={tradeOrders} filters={filters} loading={loading} />}
            </div>
        </div>
    )
}

function LedgerRecords({ trades, tradeOrders, filters, loading }: {
    tradeOrders: TradeOrderResponse[]

    trades: TradeListItem[]
    filters: LedgerFilterState
    loading: boolean
}) {
    const statuses = tradeStatuses(tradeOrders)
    const filteredTrades = filterTrades(trades, filters, statuses)

    return (
        <Card className="panel-card ledger-list-panel">
            <CardHeader className="panel-header">
                <div>
                    <CardTitle>交易记录</CardTitle>
                    <p>显示 {filteredTrades.length} / {trades.length} 笔交易</p>
                </div>
            </CardHeader>
            <CardContent className="table-container">
                {loading ? (
                    <div className="loading-state"><span className="spinner" />正在读取账本…</div>
                ) : filteredTrades.length === 0 ? (
                    <EmptyState
                        title={trades.length ? '没有找到匹配交易' : '还没有交易记录'}
                        description={trades.length ? '调整筛选条件或重置筛选。' : '记录一笔已确认交易或分红后，交易明细会显示在这里。'}
                    />
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>确认 / 到账日期</TableHead>
                                <TableHead>基金</TableHead>
                                <TableHead>类型</TableHead>
                                <TableHead className="numeric-cell">份额</TableHead>
                                <TableHead className="numeric-cell">单位净值</TableHead>
                                <TableHead className="numeric-cell">手续费</TableHead>
                                <TableHead className="numeric-cell">实付 / 实收 / 转投</TableHead>
                                <TableHead>状态</TableHead>
                                <TableHead>操作</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {filteredTrades.map((trade) => (
                                <TableRow key={trade.id}>
                                    <TableCell className="date-cell">{formatDate(trade.date)}</TableCell>
                                    <TableCell>
                                        <span className="fund-name">{displayedFundName(trade)}</span>
                                        <span className="fund-code">{trade.fundCode}</span>
                                    </TableCell>
                                    <TradeRecordCells trade={trade} />
                                    <TableCell>{tradeStatusLabel(trade, statuses)}</TableCell>
                                    <TableCell><TradeActions trade={trade} /></TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </CardContent>
        </Card>
    )
}
