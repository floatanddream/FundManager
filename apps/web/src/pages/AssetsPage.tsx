import { Alert } from '@/components/ui/alert'
import { Spinner } from '@/components/ui/spinner'
import { Empty } from '@/components/ui/empty'
import { lazy, Suspense, useState, type KeyboardEvent } from 'react'
import {
    ArrowDownLeft, ArrowUpRight, BadgeCheck, CalendarDays, ChartNoAxesCombined, ChevronRight,
    Clock3, Coins, Search, TrendingUp, Wallet,
} from 'lucide-react'
import type { AssetSummaryResponse, TradeListItem } from '@fundmanager/contracts'
import type { LedgerSession } from '@/stores/session'
import { navigate as changeRoute } from '@/app/routes'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { displayedFundName, formatDate, formatMoney, formatProfit, percentage, profitClass, tradeTypeLabel } from '@/lib/format'

const IndustryDistribution = lazy(() => import('@/pages/IndustryDistribution')
    .then((module) => ({ default: module.IndustryDistribution })))

/** 展示账本汇总和最近交易，持仓搜索仅筛选明细列表。 */
export function AssetsPage({ assets, trades, loading, session }: {
    assets: AssetSummaryResponse

    trades: TradeListItem[]

    loading: boolean

    session: LedgerSession
}) {
    const recentTrades = trades.filter((trade) => !trade.voided).slice(0, 4)
    const [search, setSearch] = useState('')
    const filteredPositions = assets.positions.filter((position) => {
        const query = search.trim().toLocaleLowerCase()
        return !query
            || position.fundCode.toLocaleLowerCase().includes(query)
            || displayedFundName(position).toLocaleLowerCase().includes(query)
    })
    const estimatedPositionCount = assets.positions.filter((position) => position.navSource === 'trade').length

    return (
        <>
            <Card className="metric-grid" aria-label="资产概览">
                <div className="metric-primary">
                    <span><Wallet aria-hidden="true" />总市值 · {assets.positions.length} 只基金</span>
                    <strong>{formatMoney(assets.totalValue)}</strong>
                    <small>持仓成本 {formatMoney(assets.totalCost)}</small>
                </div>
                <div className="metric-primary">
                    <span><CalendarDays aria-hidden="true" />最近确认日收益</span>
                    <strong className={assets.dailyProfit === null ? '' : profitClass(assets.dailyProfit)}>
                        {assets.dailyProfit === null ? '--' : formatProfit(assets.dailyProfit)}
                    </strong>
                    <small>{assets.profitDate
                        ? `${formatDate(assets.profitDate)} · 已更新 ${assets.updatedCount}/${assets.positions.length} 只`
                        : '暂无确认收益'}</small>
                </div>
                <div>
                    <span><ChartNoAxesCombined aria-hidden="true" />累计盈亏</span>
                    <strong className={profitClass(assets.holdingProfit + assets.realizedProfit)}>
                        {formatProfit(assets.holdingProfit + assets.realizedProfit)}
                    </strong>
                </div>
                <div>
                    <span><TrendingUp aria-hidden="true" />持有盈亏</span>
                    <strong className={profitClass(assets.holdingProfit)}>{formatProfit(assets.holdingProfit)}</strong>
                </div>
                <div>
                    <span><BadgeCheck aria-hidden="true" />已实现盈亏</span>
                    <strong className={profitClass(assets.realizedProfit)}>{formatProfit(assets.realizedProfit)}</strong>
                </div>
            </Card>
            {estimatedPositionCount > 0 ? (
                <Alert role="status" className="notice notice-estimate">
                    <Clock3 aria-hidden="true" size={17} />
                    <span>
                        {estimatedPositionCount} 只基金暂按最近交易净值估算市值和持有盈亏。
                    </span>
                </Alert>
            ) : null}

            <section className="asset-layout">
                <Card className="panel-card holdings-panel">
                    <CardHeader className="panel-header">
                        <CardTitle>当前持仓</CardTitle>
                        <div className="search-field">
                            <Search aria-hidden="true" size={17} />
                            <Input
                                aria-label="搜索基金名称或代码"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="搜索基金名称或代码"
                            />
                        </div>
                    </CardHeader>
                    <CardContent className="table-container">
                        {loading ? (
                            <div className="loading-state"><Spinner />正在读取账本…</div>
                        ) : filteredPositions.length === 0 ? (
                            <EmptyState
                                title={search ? '没有找到匹配基金' : '账本里还没有持仓'}
                                description={search ? '检查基金名称或代码后再试。' : '在交易账本记录一笔已确认申购后，持仓会显示在这里。'}
                            />
                        ) : (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>基金</TableHead>
                                        <TableHead className="numeric-cell">市值</TableHead>
                                        <TableHead className="numeric-cell">持有盈亏</TableHead>
                                        <TableHead className="numeric-cell">最近确认日收益</TableHead>
                                        <TableHead className="numeric-cell">收益率</TableHead>
                                        <TableHead><span className="visually-hidden">打开</span></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredPositions.map((position) => {
                                        const yieldRate = position.cost === 0
                                            ? 0
                                            : position.holdingProfit / position.cost * 100
                                        const hasLatestDailyProfit = position.profitDate !== null
                                            && position.profitDate === assets.profitDate
                                            && position.dailyProfit !== null
                                        const openPosition = () => changeRoute({
                                            page: 'position',
                                            fundCode: position.fundCode,
                                        })
                                        const openWithKeyboard = (event: KeyboardEvent<HTMLTableRowElement>) => {
                                            if (event.key === 'Enter' || event.key === ' ') {
                                                event.preventDefault()
                                                openPosition()
                                            }
                                        }
                                        return (
                                            <TableRow
                                                key={position.fundCode}
                                                className="clickable-row"
                                                tabIndex={0}
                                                aria-label={`查看 ${displayedFundName(position)} 资产详情`}
                                                onClick={openPosition}
                                                onKeyDown={openWithKeyboard}
                                            >
                                                <TableCell>
                                                    <span className="fund-name">{displayedFundName(position)}</span>
                                                    <span className="fund-code">
                                                        {position.fundCode}
                                                        {position.navSource === 'trade' ? (
                                                            <span className="estimate-inline"> · 估算</span>
                                                        ) : null}
                                                    </span>
                                                </TableCell>
                                                <TableCell className="numeric-cell">
                                                    {formatMoney(position.value)}
                                                </TableCell>
                                                <TableCell
                                                    className={`numeric-cell ${profitClass(position.holdingProfit)}`}
                                                >
                                                    {formatProfit(position.holdingProfit)}
                                                </TableCell>
                                                <TableCell
                                                    className={`numeric-cell ${hasLatestDailyProfit
                                                        ? profitClass(position.dailyProfit ?? 0) : ''}`}
                                                >
                                                    {hasLatestDailyProfit ? (
                                                        <span className="daily-profit-cell">
                                                            <strong>{formatProfit(position.dailyProfit ?? 0)}</strong>
                                                            <small>{formatDate(position.profitDate ?? '')}</small>
                                                        </span>
                                                    ) : <span className="text-muted-foreground">待更新</span>}
                                                </TableCell>
                                                <TableCell
                                                    className={`numeric-cell ${profitClass(position.holdingProfit)}`}
                                                >
                                                    {yieldRate > 0 ? '+' : ''}{percentage.format(yieldRate)}%
                                                </TableCell>
                                                <TableCell className="row-chevron"><ChevronRight size={16} aria-hidden="true" /></TableCell>
                                            </TableRow>
                                        )
                                    })}
                                </TableBody>
                            </Table>
                        )}
                        {filteredPositions.length > 0 ? (
                            <div className="table-summary">
                                <span>合计 · {assets.positions.length} 只基金</span>
                                <strong>{formatMoney(assets.totalValue)}</strong>
                                <strong className={profitClass(assets.holdingProfit)}>
                                    {formatProfit(assets.holdingProfit)}
                                </strong>
                            </div>
                        ) : null}
                    </CardContent>
                </Card>

                <div className="side-panels">
                    <Suspense fallback={
                        <Card className="panel-card">
                            <CardContent><div className="loading-state"><Spinner />正在加载行业分布…</div></CardContent>
                        </Card>
                    }>
                        <IndustryDistribution session={session} />
                    </Suspense>
                    <Card className="panel-card recent-panel">
                        <CardHeader className="panel-header compact-header">
                            <CardTitle>最近交易</CardTitle>
                            <Button variant="ghost" size="sm" onClick={() => changeRoute({ page: 'ledger' })}>
                                查看全部<ChevronRight aria-hidden="true" />
                            </Button>
                        </CardHeader>
                        <CardContent>
                            {recentTrades.length === 0 ? (
                                <Empty className="small-empty">暂无交易记录</Empty>
                            ) : (
                                <div className="recent-list">
                                    {recentTrades.map((trade) => (
                                        <div className="recent-item" key={trade.id}>
                                            <div className={`trade-type-icon ${trade.type}`}>
                                                {trade.type === 'buy'
                                                    ? <ArrowDownLeft aria-hidden="true" size={17} />
                                                    : trade.type === 'sell'
                                                        ? <ArrowUpRight aria-hidden="true" size={17} />
                                                        : <Coins aria-hidden="true" size={17} />}
                                            </div>
                                            <div className="recent-name">
                                                <strong>{displayedFundName(trade)}</strong>
                                                <span>{formatDate(trade.date)}</span>
                                            </div>
                                            <span className="recent-action">
                                                {tradeTypeLabel(trade.type)}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </section>
        </>
    )
}
