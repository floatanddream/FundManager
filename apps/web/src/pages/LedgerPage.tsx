import { useState } from 'react'
import { BadgeCheck, Search } from 'lucide-react'
import type { TradeListItem } from '@fundmanager/contracts'
import { TradeForm, type RecordTrade } from '@/components/TradeForm'
import { EmptyState } from '@/components/EmptyState'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { displayedFundName, formatDate, formatMoney, formatQuantity, unitPrice } from '@/lib/format'

/** 切离账本页时隐藏录入表单，保持它挂载以保留未提交的草稿。 */
export function LedgerPage({ trades, loading, hidden, submitting, onRecordTrade }: {
    trades: TradeListItem[]

    loading: boolean

    hidden: boolean

    submitting: boolean

    onRecordTrade: RecordTrade
}) {
    return (
        <div hidden={hidden}>
            <div className="ledger-layout">
                <Card className="panel-card trade-form-panel">
                    <CardHeader className="panel-header">
                        <div>
                            <CardTitle>记录已确认交易</CardTitle>
                            <p>填写销售平台确认后的份额与单位净值</p>
                        </div>
                        <div className="confirmed-badge"><BadgeCheck aria-hidden="true" size={15} />已确认</div>
                    </CardHeader>
                    <CardContent>
                        <TradeForm submitting={submitting} onRecordTrade={onRecordTrade} />
                    </CardContent>
                </Card>

                {hidden ? null : <LedgerRecords trades={trades} loading={loading} />}
            </div>
        </div>
    )
}

function LedgerRecords({ trades, loading }: { trades: TradeListItem[]; loading: boolean }) {
    const [search, setSearch] = useState('')
    const filteredTrades = trades.filter((trade) => {
        const query = search.trim().toLocaleLowerCase()
        return !query
            || trade.fundCode.toLocaleLowerCase().includes(query)
            || displayedFundName(trade).toLocaleLowerCase().includes(query)
    })

    return (
        <Card className="panel-card ledger-list-panel">
            <CardHeader className="panel-header">
                <div>
                    <CardTitle>交易记录</CardTitle>
                    <p>共 {trades.length} 笔已确认交易</p>
                </div>
                <div className="search-field small-search">
                    <Search aria-hidden="true" size={17} />
                    <Input
                        aria-label="搜索交易基金名称或代码"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="搜索基金"
                    />
                </div>
            </CardHeader>
            <CardContent className="table-container">
                {loading ? (
                    <div className="loading-state"><span className="spinner" />正在读取账本…</div>
                ) : filteredTrades.length === 0 ? (
                    <EmptyState
                        title={search ? '没有找到匹配交易' : '还没有交易记录'}
                        description={search ? '检查基金名称或代码后再试。' : '记录一笔已确认申购或赎回后，交易明细会显示在这里。'}
                    />
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>确认日期</TableHead>
                                <TableHead>基金</TableHead>
                                <TableHead>类型</TableHead>
                                <TableHead className="numeric-cell">份额</TableHead>
                                <TableHead className="numeric-cell">单位净值</TableHead>
                                <TableHead className="numeric-cell">手续费</TableHead>
                                <TableHead className="numeric-cell">实付 / 实收</TableHead>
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
    )
}
