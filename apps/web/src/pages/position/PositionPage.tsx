import { useState } from 'react'
import {
    Activity, BadgeCheck, BookOpenText, CalendarDays, ChartCandlestick, ChartNoAxesCombined,
    ChartSpline, ChevronDown, Clock3, ListCollapse, Percent, TrendingUp, Wallet,
} from 'lucide-react'
import type {
    PositionDetailResponse, PositionResponse, ProfitHistoryResponse,
    TradeOrderResponse,
} from '@fundmanager/contracts'
import type { LedgerSession } from '@/stores/session'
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
import { PositionProfitTrend } from './PositionProfitTrend'
import { FundPerformance } from './FundPerformance'
import { IntradayHistory } from './IntradayHistory'
import { PositionProfitHistory } from '@/pages/position/PositionProfitHistory'
import { LedgerFilters } from '@/components/LedgerFilters'
import { emptyLedgerFilters, filterTrades, tradeStatuses, tradeStatusLabel, type LedgerFilterState } from '@/lib/ledger-filters'
import {
    displayedFundName, formatDate, formatMoney, formatProfit, formatQuantity, percentage, profitClass, unitPrice,
} from '@/lib/format'

const views = [
    { name: '个人盈亏', icon: ChartSpline },
    { name: '基金走势', icon: ChartCandlestick },
    { name: '盘中估值', icon: Activity },
] as const

/** 组合当前基金的持仓汇总、交易历史与固定基金的录入入口。 */
export function PositionPage({
    detail,
    profitHistory,
    profitHistoryLoading,
    profitHistoryError,
    session,
    fundCode,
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
    session: LedgerSession
    fundCode: string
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
    const [showMetrics, setShowMetrics] = useState(false)
    const [showAllTrades, setShowAllTrades] = useState(false)
    const [showHistory, setShowHistory] = useState(false)
    const [filters, setFilters] = useState<LedgerFilterState>(emptyLedgerFilters)
    const [selectedHistoryDate, setSelectedHistoryDate] = useState<string | null>(null)
    const [view, setView] = useState<typeof views[number]['name']>('个人盈亏')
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
                <div className="position-overview">
                    <div className="position-value-block">
                        <span><Wallet aria-hidden="true" />当前市值</span>
                        <strong>{formatMoney(activePosition.value)}</strong>
                    </div>
                    <div className="position-metrics">
                        <div>
                            <span>
                                <CalendarDays aria-hidden="true" />
                                最近确认日收益{activePosition.profitDate ? ` · ${formatDate(activePosition.profitDate)}` : ''}
                            </span>
                            <strong className={activePosition.dailyProfit === null ? '' : profitClass(activePosition.dailyProfit)}>
                                {activePosition.dailyProfit === null ? '--' : formatProfit(activePosition.dailyProfit)}
                            </strong>
                        </div>
                        <div>
                            <span><TrendingUp aria-hidden="true" />持有盈亏</span>
                            <strong className={profitClass(activePosition.holdingProfit)}>
                                {formatProfit(activePosition.holdingProfit)}
                            </strong>
                        </div>
                        <div>
                            <span><Percent aria-hidden="true" />持有收益率</span>
                            <strong className={profitClass(activePosition.holdingProfit)}>
                                {activePosition.cost === 0 ? '--' : `${holdingYield > 0 ? '+' : ''}${percentage.format(holdingYield)}%`}
                            </strong>
                        </div>
                        <div>
                            <span><ChartNoAxesCombined aria-hidden="true" />累计盈亏</span>
                            <strong className={profitClass(activePosition.holdingProfit + activePosition.realizedProfit)}>
                                {formatProfit(activePosition.holdingProfit + activePosition.realizedProfit)}
                            </strong>
                        </div>
                    </div>
                </div>
                <Button variant="ghost" size="sm" className="justify-self-start" aria-expanded={showMetrics}
                    onClick={() => setShowMetrics(!showMetrics)}>
                    <ListCollapse aria-hidden="true" />
                    {showMetrics ? '收起持仓明细' : '持仓明细'}
                    <ChevronDown aria-hidden="true" className={showMetrics ? 'rotate-180' : ''} />
                </Button>
                {showMetrics && (
                    <div className="position-metrics position-breakdown border-t pt-4">
                        <div><span>持有份额</span><strong>{formatQuantity(activePosition.shares)}</strong></div>
                        <div><span>可用份额</span><strong>{formatQuantity(activePosition.availableShares)}</strong></div>
                        <div><span>持仓成本</span><strong>{formatMoney(activePosition.cost)}</strong></div>
                        <div>
                            <span>单位成本</span>
                            <strong>{activePosition.unitCost === null ? '--' : unitPrice.format(activePosition.unitCost)}</strong>
                        </div>
                        <div><span>单位净值</span><strong>{unitPrice.format(activePosition.nav)}</strong></div>
                        <div>
                            <span>已实现盈亏（含分红）</span>
                            <strong className={profitClass(activePosition.realizedProfit)}>
                                {formatProfit(activePosition.realizedProfit)}
                            </strong>
                        </div>
                    </div>
                )}
            </Card>

            <section aria-label="走势" className="grid min-w-0 gap-3">
                <div className="trend-switch" role="group" aria-label="切换走势">
                    {views.map(({ name, icon: Icon }) => (
                        <Button key={name} variant="ghost" aria-pressed={view === name} onClick={() => setView(name)}>
                            <Icon aria-hidden="true" />{name}
                        </Button>
                    ))}
                </div>
                {view === '个人盈亏' && (
                    <PositionProfitTrend session={session} fundCode={fundCode} onSelectDate={(date) => {
                        setShowHistory(true)
                        setSelectedHistoryDate(date)
                    }} />
                )}
                {view === '基金走势' && <FundPerformance session={session} fundCode={fundCode} />}
                {view === '盘中估值' && <IntradayHistory session={session} fundCode={fundCode} estimate={detail?.intradayEstimate} />}
            </section>

            <PositionProfitHistory
                key={activePosition.fundCode}
                open={showHistory}
                onOpenChange={setShowHistory}
                history={profitHistory}
                trades={detail?.trades ?? []}
                loading={profitHistoryLoading}
                error={profitHistoryError}
                expandedDate={selectedHistoryDate}
                setExpandedDate={setSelectedHistoryDate}
            />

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

            <Card className="panel-card position-trades-card">
                <CardHeader className="panel-header">
                    <div>
                        <CardTitle>交易记录</CardTitle>
                        <p>共 {filteredTrades.length} 笔</p>
                    </div>
                    {filteredTrades.length > 5 && (
                        <Button variant="ghost" size="sm" aria-expanded={showAllTrades} onClick={() => setShowAllTrades(!showAllTrades)}>
                            {showAllTrades ? '仅看最近 5 笔' : '查看全部'}
                        </Button>
                    )}
                </CardHeader>
                <CardContent className="table-container">
                    {!detail || filteredTrades.length === 0 ? (
                        <EmptyState title="暂无交易记录" description="请检查筛选条件或录入交易。" />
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
                                {(showAllTrades ? filteredTrades : filteredTrades.slice(0, 5)).map((trade) => (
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
