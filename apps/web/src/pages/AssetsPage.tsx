import { useState, type KeyboardEvent } from 'react'
import { ArrowDownLeft, ArrowUpRight, BadgeCheck, Clock3, Coins, Search, Wallet } from 'lucide-react'
import type { AssetSummaryResponse, TradeListItem } from '@fundmanager/contracts'
import { navigate as changeRoute } from '@/app/routes'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { displayedFundName, formatDate, formatMoney, formatProfit, percentage, profitClass, tradeTypeLabel } from '@/lib/format'

function MetricCard({
    label,
    value,
    detail,
    icon: Icon,
    valueClass = '',
}: {
    label: string
    value: string
    detail?: string
    icon: typeof Wallet
    valueClass?: string
}) {
    return (
        <Card className="metric-card">
            <CardContent className="metric-content">
                <div className="metric-icon"><Icon aria-hidden="true" size={18} /></div>
                <span className="metric-label">{label}</span>
                <strong className={`metric-value ${valueClass}`}>{value}</strong>
                {detail ? <span className="metric-detail">{detail}</span> : null}
            </CardContent>
        </Card>
    )
}

/** 展示账本汇总和最近交易，持仓搜索仅筛选明细列表。 */
export function AssetsPage({ assets, trades, loading }: {
    assets: AssetSummaryResponse

    trades: TradeListItem[]

    loading: boolean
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
            <div className="metric-grid">
                <MetricCard
                    label="总市值"
                    value={formatMoney(assets.totalValue)}
                    detail={`${assets.positions.length} 只持有基金`}
                    icon={Wallet}
                />
                <MetricCard
                    label="持仓成本"
                    value={formatMoney(assets.totalCost)}
                    detail="当前持仓成本"
                    icon={Coins}
                />
                <MetricCard
                    label="持有盈亏"
                    value={formatMoney(assets.holdingProfit)}
                    detail="按已返回净值计算"
                    icon={ArrowUpRight}
                    valueClass={profitClass(assets.holdingProfit)}
                />
                <MetricCard
                    label="已实现盈亏"
                    value={formatMoney(assets.realizedProfit)}
                    detail="包含赎回与分红"
                    icon={BadgeCheck}
                    valueClass={profitClass(assets.realizedProfit)}
                />
                <MetricCard
                    label="累计盈亏"
                    value={formatMoney(assets.holdingProfit + assets.realizedProfit)}
                    detail="持有盈亏 + 已实现盈亏"
                    icon={ArrowUpRight}
                    valueClass={profitClass(assets.holdingProfit + assets.realizedProfit)}
                />
                <MetricCard
                    label="最近确认日收益"
                    value={assets.dailyProfit === null ? '--' : formatProfit(assets.dailyProfit)}
                    detail={assets.profitDate
                        ? `${formatDate(assets.profitDate)} · 已更新 ${assets.updatedCount}/${assets.positions.length} 只`
                        : '暂无确认收益'}
                    icon={Clock3}
                    valueClass={assets.dailyProfit === null ? '' : profitClass(assets.dailyProfit)}
                />
            </div>
            {estimatedPositionCount > 0 ? (
                <div className="notice notice-estimate">
                    <Clock3 aria-hidden="true" size={17} />
                    <span>
                        {estimatedPositionCount} 只基金暂按最近交易净值估算市值和持有盈亏，确认净值更新后会自动替换。
                    </span>
                </div>
            ) : null}

            <section className="asset-layout">
                <Card className="panel-card holdings-panel">
                    <CardHeader className="panel-header">
                        <div>
                            <CardTitle>当前持仓</CardTitle>
                            <p>点击基金查看份额、成本与相关交易</p>
                        </div>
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
                            <div className="loading-state"><span className="spinner" />正在读取账本…</div>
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
                                                <TableCell className="row-chevron">›</TableCell>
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
                    <Card className="panel-card">
                        <CardHeader className="panel-header compact-header">
                            <div>
                                <CardTitle>行业分布</CardTitle>
                                <p>按持有基金披露的底层行业汇总</p>
                            </div>
                        </CardHeader>
                        <CardContent>
                            <EmptyState
                                title="行业披露数据尚未接入"
                                description="当前接口只返回持仓和净值，行业占比暂时无法计算。"
                            />
                        </CardContent>
                    </Card>
                    <Card className="panel-card recent-panel">
                        <CardHeader className="panel-header compact-header">
                            <div>
                                <CardTitle>最近交易</CardTitle>
                                <p>账本中最近记录的已确认交易</p>
                            </div>
                            <Button variant="ghost" size="sm" onClick={() => changeRoute({ page: 'ledger' })}>
                                查看全部
                            </Button>
                        </CardHeader>
                        <CardContent>
                            {recentTrades.length === 0 ? (
                                <div className="small-empty">暂无交易记录</div>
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
