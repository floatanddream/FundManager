import { useState } from 'react'
import { BadgeCheck, BookOpenText, Clock3 } from 'lucide-react'
import type { PositionDetailResponse, PositionResponse, ProfitHistoryResponse, TradeOrderResponse } from '@fundmanager/contracts'
import type { RecordTrade } from '@/components/TradeForm'
import { PositionTradeDialog } from './PositionTradeDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/EmptyState'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { TradeRecordCells } from '@/components/TradeRecordCells'
import { TradeOrders, type ConfirmOrder, type CreateOrder, type UpdateOrder } from '@/components/trade-orders'
import { TradeActions } from '@/components/TradeActions'
import { ReconciliationDialog } from '@/pages/position/ReconciliationDialog'
import { PositionProfitHistory } from '@/pages/position/PositionProfitHistory'
import { LedgerFilters } from '@/components/LedgerFilters'
import { emptyLedgerFilters, filterTrades, tradeStatuses, tradeStatusLabel, type LedgerFilterState } from '@/lib/ledger-filters'
import {
    displayedFundName, formatDate, formatMoney, formatProfit, formatQuantity, percentage, profitClass, unitPrice,
} from '@/lib/format'

const estimateTime = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
})

/** 组合当前基金的持仓汇总、交易历史与固定基金的录入入口。 */
export function PositionPage({
    detail,
    profitHistory,
    profitHistoryLoading,
    profitHistoryError,
    position,
    loading,
    onOpenLedger,
    onRecordTrade,
    submitting,
    tradeOrders,
    onCreateOrder,
    onConfirmOrder,
    onCancelOrder,
    onSettleOrder,
    orderSubmitting,
}: {
    detail: PositionDetailResponse | null
    profitHistory: ProfitHistoryResponse | null
    profitHistoryLoading: boolean
    profitHistoryError: string | undefined
    position: PositionResponse | undefined
    loading: boolean
    onOpenLedger: () => void
    onRecordTrade: RecordTrade
    submitting: boolean
    tradeOrders: TradeOrderResponse[]
    onCreateOrder: CreateOrder
    onConfirmOrder: ConfirmOrder
    onCancelOrder: UpdateOrder
    onSettleOrder: UpdateOrder
    orderSubmitting: boolean
}) {
    const [filters, setFilters] = useState<LedgerFilterState>(emptyLedgerFilters)
    const activePosition = detail?.position ?? position

    if (loading) {
        return <div className="loading-state detail-loading"><span className="spinner" />正在读取基金资产…</div>
    }

    if (!activePosition) {
        return (
            <Card className="panel-card detail-not-found">
                <EmptyState title="没有找到这只持仓基金" description="请从我的资产列表重新选择基金。" />
            </Card>
        )
    }

    const holdingYield = activePosition.cost === 0
        ? 0
        : activePosition.holdingProfit / activePosition.cost * 100
    const estimate = detail?.intradayEstimate
    const statuses = tradeStatuses(tradeOrders)
    const filteredTrades = filterTrades(detail?.trades ?? [], filters, statuses)

    return (
        <div className="position-page">
            <Card className="position-summary-card">
                <div className="position-summary-head">
                    <div>
                        <div className="position-name-row">
                            <h2>{displayedFundName(activePosition)}</h2>
                            <span className="fund-code large-code">{activePosition.fundCode}</span>
                        </div>
                        <span className="nav-source">
                            {activePosition.navSource === 'confirmed'
                                ? <><BadgeCheck aria-hidden="true" size={15} />确认净值 · {activePosition.navDate}</>
                                : <><Clock3 aria-hidden="true" size={15} />按最近交易净值估算 · {activePosition.navDate}</>}
                        </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <PositionTradeDialog
                            key={activePosition.fundCode}
                            position={activePosition}
                            onRecordTrade={onRecordTrade}
                            submitting={submitting}
                        />
                        <Button onClick={onOpenLedger}><BookOpenText aria-hidden="true" />查看交易账本</Button>
                        <ReconciliationDialog fundCode={activePosition.fundCode} />
                    </div>
                </div>
                <div className="position-value-block">
                    <span>当前市值</span>
                    <strong>{formatMoney(activePosition.value)}</strong>
                </div>
                <div className="position-metrics">
                    <div><span>持有份额</span><strong>{formatQuantity(activePosition.shares)}</strong></div>
                    <div><span>可用份额</span><strong>{formatQuantity(activePosition.availableShares)}</strong></div>
                    <div><span>持仓成本</span><strong>{formatMoney(activePosition.cost)}</strong></div>
                    <div>
                        <span>单位成本</span>
                        <strong>{activePosition.unitCost === null ? '--' : unitPrice.format(activePosition.unitCost)}</strong>
                    </div>
                    <div><span>单位净值</span><strong>{unitPrice.format(activePosition.nav)}</strong></div>
                    <div>
                        <span>最近确认日收益{activePosition.profitDate ? ` · ${formatDate(activePosition.profitDate)}` : ''}</span>
                        <strong className={activePosition.dailyProfit === null ? '' : profitClass(activePosition.dailyProfit)}>
                            {activePosition.dailyProfit === null ? '--' : formatProfit(activePosition.dailyProfit)}
                        </strong>
                    </div>
                    <div>
                        <span>持有盈亏</span>
                        <strong className={profitClass(activePosition.holdingProfit)}>{formatProfit(activePosition.holdingProfit)}</strong>
                    </div>
                    <div>
                        <span>持有收益率</span>
                        <strong className={profitClass(activePosition.holdingProfit)}>
                            {activePosition.cost === 0 ? '--' : `${holdingYield > 0 ? '+' : ''}${percentage.format(holdingYield)}%`}
                        </strong>
                    </div>
                    <div>
                        <span>已实现盈亏（含分红）</span>
                        <strong className={profitClass(activePosition.realizedProfit)}>
                            {formatProfit(activePosition.realizedProfit)}
                        </strong>
                    </div>
                    <div>
                        <span>累计盈亏</span>
                        <strong className={profitClass(activePosition.holdingProfit + activePosition.realizedProfit)}>
                            {formatProfit(activePosition.holdingProfit + activePosition.realizedProfit)}
                        </strong>
                    </div>
                </div>
            </Card>

            {activePosition.shares > 0 && detail && (
                <Card className="panel-card">
                    <CardHeader className="panel-header">
                        <CardTitle>盘中估值</CardTitle>
                        {estimate && (
                            <p><time dateTime={estimate.estimatedAt}>{estimateTime.format(new Date(estimate.estimatedAt))}</time> 北京时间</p>
                        )}
                    </CardHeader>
                    <CardContent>
                        {estimate ? (
                            <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                                <div>
                                    <dt className="text-muted-foreground">估算净值</dt>
                                    <dd className="mt-1 font-semibold">{unitPrice.format(estimate.nav)}</dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">预估涨跌</dt>
                                    <dd className={`mt-1 font-semibold ${profitClass(estimate.changePercent)}`}>
                                        {estimate.changePercent > 0 ? '+' : ''}{percentage.format(estimate.changePercent)}%
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">预估市值</dt>
                                    <dd className="mt-1 font-semibold">{formatMoney(estimate.value)}</dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">预估持有盈亏</dt>
                                    <dd className={`mt-1 font-semibold ${profitClass(estimate.holdingProfit)}`}>
                                        {formatProfit(estimate.holdingProfit)}
                                    </dd>
                                </div>
                            </dl>
                        ) : <p className="text-sm text-muted-foreground">暂无盘中估值</p>}
                    </CardContent>
                </Card>
            )}

            <LedgerFilters value={filters} onChange={setFilters} showFund={false} />
            <TradeOrders
                key={activePosition.fundCode}
                orders={tradeOrders}
                trades={detail?.trades ?? []}
                filters={filters}
                fundCode={activePosition.fundCode}
                fundName={displayedFundName(activePosition)}
                availableShares={activePosition.availableShares}
                loading={!detail}
                submitting={orderSubmitting}
                showForm
                collapsibleForm
                onCreate={onCreateOrder}
                onConfirm={onConfirmOrder}
                onCancel={onCancelOrder}
                onSettle={onSettleOrder}
            />

            <Card className="panel-card detail-history-card">
                <CardHeader className="panel-header">
                    <div>
                        <CardTitle>累计盈亏走势</CardTitle>
                        <p>当前持仓的个人收益变化</p>
                    </div>
                    <div className="period-options" aria-label="收益区间">
                        {['今日', '近1周', '近1月', '近3月', '持有以来'].map((period, index) => (
                            <button type="button" className={index === 4 ? 'selected' : ''} key={period} disabled={index !== 4}>
                                {period}
                            </button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="chart-empty">
                        <div className="chart-empty-mark"><Clock3 aria-hidden="true" /></div>
                        <strong>累计盈亏曲线将在后续接入</strong>
                        <span>每日确认净值和累计盈亏已可在下方明细中查看。</span>
                    </div>
                </CardContent>
            </Card>

            <PositionProfitHistory
                key={activePosition.fundCode}
                history={profitHistory}
                trades={detail?.trades ?? []}
                loading={profitHistoryLoading}
                error={profitHistoryError}
            />

            <Card className="panel-card position-trades-card">
                <CardHeader className="panel-header">
                    <div>
                        <CardTitle>交易记录</CardTitle>
                        <p>显示 {filteredTrades.length} / {detail?.trades.length ?? 0} 笔相关交易</p>
                    </div>
                </CardHeader>
                <CardContent className="table-container">
                    {!detail || filteredTrades.length === 0 ? (
                        <EmptyState title="暂无交易记录" description="该基金尚无可展示的账本交易。" />
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>确认 / 到账日期</TableHead>
                                    <TableHead>交易类型</TableHead>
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
                                    <TableRow key={trade.id} className={trade.voided ? 'opacity-60' : undefined}>
                                        <TableCell>{formatDate(trade.date)}</TableCell>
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
        </div>
    )
}
