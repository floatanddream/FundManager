import type { TradeListItem } from '@fundmanager/contracts'
import { TableCell } from '@/components/ui/table'
import { formatMoney, formatQuantity, tradeTypeLabel, unitPrice } from '@/lib/format'

/** 账本和资产详情共用交易明细列，红利再投单列转投金额，避免误读为现金到账。 */
export function TradeRecordCells({ trade }: { trade: TradeListItem }) {
    return (
        <>
            <TableCell>
                <span className={`trade-pill ${trade.type}`}>
                    {tradeTypeLabel(trade.type)}
                </span>
            </TableCell>
            <TableCell className="numeric-cell">
                {trade.type === 'cash_dividend' ? '—' : formatQuantity(trade.shares)}
            </TableCell>
            <TableCell className="numeric-cell">
                {trade.type === 'buy' || trade.type === 'sell' ? unitPrice.format(trade.nav) : '—'}
            </TableCell>
            <TableCell className="numeric-cell">
                {trade.type === 'buy' || trade.type === 'sell' ? formatMoney(trade.fee) : '—'}
            </TableCell>
            <TableCell className="numeric-cell strong-cell">
                {trade.type === 'dividend_reinvestment'
                    ? `转投 ${formatMoney(trade.dividendAmount)}`
                    : formatMoney(trade.cashAmount)}
            </TableCell>
        </>
    )
}
