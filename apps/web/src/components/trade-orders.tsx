import type { ConfirmTradeOrderRequest, CreateTradeOrderRequest, TradeOrderResponse } from '@fundmanager/contracts'
import { useState } from 'react'
import { CircleAlert, Search } from 'lucide-react'
import type { ApiFailure } from '@/api/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { displayedFundName, formatDate, formatMoney, formatQuantity } from '@/lib/format'
import { ConfirmOrderDialog, TradeOrderForm } from '@/components/TradeOrderForm'

export type CreateOrder = (order: CreateTradeOrderRequest, idempotencyKey: string) => Promise<TradeOrderResponse>
export type ConfirmOrder = (id: string, confirmation: ConfirmTradeOrderRequest) => Promise<TradeOrderResponse>
export type UpdateOrder = (id: string) => Promise<TradeOrderResponse>

/** 展示交易申请并提供手工确认、撤销和赎回到账处理。 */
export function TradeOrders({
    orders, fundCode, fundName, availableShares, loading, submitting, showForm, collapsibleForm,
    onCreate, onConfirm, onCancel, onSettle,
}: {
    orders: TradeOrderResponse[]

    fundCode?: string

    fundName?: string

    availableShares?: number

    loading: boolean

    submitting: boolean

    showForm: boolean

    collapsibleForm?: boolean

    onCreate: CreateOrder

    onConfirm: ConfirmOrder

    onCancel: UpdateOrder

    onSettle: UpdateOrder
}) {
    const [search, setSearch] = useState('')
    const [error, setError] = useState('')
    const [formOpen, setFormOpen] = useState(false)
    const filteredOrders = orders.filter((order) => {
        const query = search.trim().toLocaleLowerCase()
        return !query || order.fundCode.toLocaleLowerCase().includes(query)
            || displayedFundName(order).toLocaleLowerCase().includes(query)
    })

    async function updateOrder(action: UpdateOrder, id: string) {
        setError('')
        try {
            await action(id)
        } catch (failure) {
            setError((failure as ApiFailure).message || '更新申请状态失败。')
        }
    }

    return (
        <Card className="panel-card">
            <CardHeader className="panel-header">
                <div><CardTitle>交易申请</CardTitle><p>收到销售平台确认单后，请手动确认交易</p></div>
                {!fundCode ? (
                    <div className="search-field small-search">
                        <Search aria-hidden="true" size={17} />
                        <Input aria-label="搜索申请基金名称或代码" value={search}
                            onChange={(event) => setSearch(event.target.value)} placeholder="搜索基金" />
                    </div>
                ) : null}
            </CardHeader>
            <CardContent className="space-y-4">
                {collapsibleForm ? (
                    <Button type="button" variant="outline" disabled={submitting} onClick={() => setFormOpen(!formOpen)}>
                        {formOpen ? '收起申请表单' : '记录申购或赎回申请'}
                    </Button>
                ) : null}
                <div hidden={!showForm || (collapsibleForm && !formOpen)}>
                    <TradeOrderForm
                        fundCode={fundCode}
                        fundName={fundName}
                        availableShares={availableShares}
                        submitting={submitting}
                        onCreate={onCreate}
                    />
                </div>
                {error ? <p className="form-error" role="alert"><CircleAlert aria-hidden="true" size={17} />{error}</p> : null}
                {loading ? (
                    <div className="loading-state"><span className="spinner" />正在读取申请…</div>
                ) : filteredOrders.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{search ? '没有找到匹配申请' : '暂无交易申请'}</p>
                ) : (
                    <div className="table-container">
                        <Table>
                            <TableHeader><TableRow>
                                <TableHead>申请日期</TableHead>
                                {!fundCode ? <TableHead>基金</TableHead> : null}
                                <TableHead>类型</TableHead><TableHead>预计确认</TableHead><TableHead>状态</TableHead>
                                <TableHead className="numeric-cell">申请金额 / 份额</TableHead>
                                <TableHead className="numeric-cell">实付 / 实收</TableHead><TableHead>操作</TableHead>
                            </TableRow></TableHeader>
                            <TableBody>
                                {filteredOrders.map((order) => (
                                    <TableRow key={order.id}>
                                        <TableCell>{formatDate(order.date)}</TableCell>
                                        {!fundCode ? <TableCell>
                                            <span className="fund-name">{displayedFundName(order)}</span>
                                            <span className="fund-code">{order.fundCode}</span>
                                        </TableCell> : null}
                                        <TableCell>{order.type === 'buy' ? '申购' : '赎回'}</TableCell>
                                        <TableCell>{order.expectedDate ? formatDate(order.expectedDate) : '—'}</TableCell>
                                        <TableCell>{orderStatus(order.status)}</TableCell>
                                        <TableCell className="numeric-cell">
                                            {order.type === 'buy' ? formatMoney(order.amount) : `${formatQuantity(order.shares)} 份`}
                                        </TableCell>
                                        <TableCell className="numeric-cell">
                                            {order.cashAmount === undefined ? '—' : formatMoney(order.cashAmount)}
                                        </TableCell>
                                        <TableCell><div className="flex flex-wrap gap-2">
                                            {order.status === 'pending' ? <>
                                                <ConfirmOrderDialog order={order} submitting={submitting} onConfirm={onConfirm} />
                                                <Button type="button" size="sm" variant="outline" disabled={submitting}
                                                    onClick={() => void updateOrder(onCancel, order.id)}>撤销</Button>
                                            </> : null}
                                            {order.status === 'awaiting_settlement' ? (
                                                <Button type="button" size="sm" disabled={submitting}
                                                    onClick={() => void updateOrder(onSettle, order.id)}>标记已到账</Button>
                                            ) : null}
                                        </div></TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                )}
            </CardContent>
        </Card>
    )
}

function orderStatus(status: TradeOrderResponse['status']) {
    const labels: Record<TradeOrderResponse['status'], string> = {
        pending: '待确认',
        confirmed: '已确认',
        awaiting_settlement: '待到账',
        settled: '已到账',
        cancelled: '已撤销',
    }
    return labels[status]
}
