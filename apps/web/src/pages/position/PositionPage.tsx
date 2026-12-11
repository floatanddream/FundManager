import { BadgeCheck, BookOpenText, Clock3 } from 'lucide-react'
import type { PositionDetailResponse, PositionResponse } from '@fundmanager/contracts'
import type { RecordTrade } from '@/components/TradeForm'
import { PositionTradeDialog } from './PositionTradeDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/EmptyState'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { displayedFundName, formatDate, formatMoney, formatProfit, formatQuantity, percentage, profitClass, unitPrice } from '@/lib/format'

/** 组合当前基金的持仓汇总、交易历史与固定基金的录入入口。 */
export function PositionPage({
    detail,
    position,
    loading,
    onOpenLedger,
    onRecordTrade,
    submitting,
}: {
    detail: PositionDetailResponse | null
    position: PositionResponse | undefined
    loading: boolean
    onOpenLedger: () => void
    onRecordTrade: RecordTrade
    submitting: boolean
}) {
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
                    </div>
                </div>
                <div className="position-value-block">
                    <span>当前市值</span>
                    <strong>{formatMoney(activePosition.value)}</strong>
                </div>
                <div className="position-metrics">
                    <div><span>持有份额</span><strong>{formatQuantity(activePosition.shares)}</strong></div>
                    <div><span>持仓成本</span><strong>{formatMoney(activePosition.cost)}</strong></div>
                    <div><span>单位净值</span><strong>{unitPrice.format(activePosition.nav)}</strong></div>
                    <div>
                        <span>持有盈亏</span>
                        <strong className={profitClass(activePosition.holdingProfit)}>{formatProfit(activePosition.holdingProfit)}</strong>
                    </div>
                    <div>
                        <span>持有收益率</span>
                        <strong className={profitClass(activePosition.holdingProfit)}>
                            {holdingYield > 0 ? '+' : ''}{percentage.format(holdingYield)}%
                        </strong>
                    </div>
                    <div>
                        <span>已实现盈亏</span>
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
                        <strong>历史盈亏走势尚未接入</strong>
                        <span>当前 API 提供最新持仓和交易记录，历史每日净值与持仓快照接入后即可生成走势。</span>
                    </div>
                </CardContent>
            </Card>

            <Card className="panel-card position-trades-card">
                <CardHeader className="panel-header">
                    <div>
                        <CardTitle>交易记录</CardTitle>
                        <p>{detail?.trades.length ?? 0} 笔与此基金相关的已确认交易</p>
                    </div>
                </CardHeader>
                <CardContent className="table-container">
                    {!detail || detail.trades.length === 0 ? (
                        <EmptyState title="暂无交易记录" description="该基金尚无可展示的账本交易。" />
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>确认日期</TableHead>
                                    <TableHead>交易类型</TableHead>
                                    <TableHead className="numeric-cell">份额</TableHead>
                                    <TableHead className="numeric-cell">单位净值</TableHead>
                                    <TableHead className="numeric-cell">手续费</TableHead>
                                    <TableHead className="numeric-cell">实付 / 实收</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {detail.trades.map((trade) => (
                                    <TableRow key={trade.id}>
                                        <TableCell>{formatDate(trade.date)}</TableCell>
                                        <TableCell>
                                            <span className={`trade-pill ${trade.type}`}>
                                                {trade.type === 'buy' ? '申购' : '赎回'}
                                            </span>
                                        </TableCell>
                                        <TableCell className="numeric-cell">{formatQuantity(trade.shares)}</TableCell>
                                        <TableCell className="numeric-cell">{unitPrice.format(trade.nav)}</TableCell>
                                        <TableCell className="numeric-cell">{formatMoney(trade.fee)}</TableCell>
                                        <TableCell className="numeric-cell strong-cell">
                                            {formatMoney(trade.cashAmount)}
                                        </TableCell>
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
