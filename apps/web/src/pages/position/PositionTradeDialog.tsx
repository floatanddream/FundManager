import { useState } from 'react'
import type { PositionResponse, TradeType } from '@fundmanager/contracts'
import { TradeForm, type RecordTrade } from '@/components/TradeForm'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { displayedFundName, tradeTypeLabel } from '@/lib/format'

/** 根据入口确定交易类型，保存成功后关闭弹窗。 */
export function PositionTradeDialog({ position, submitting, onRecordTrade }: {
    position: PositionResponse

    submitting: boolean

    onRecordTrade: RecordTrade
}) {
    const [open, setOpen] = useState(false)
    const [type, setType] = useState<TradeType>('buy')
    const action = tradeTypeLabel(type)
    const fundName = displayedFundName(position)

    return (
        <Dialog open={open} onOpenChange={(nextOpen) => {
            if (!submitting) {
                setOpen(nextOpen)
            }
        }}>
            <DialogTrigger render={<Button variant="outline" />} onClick={() => setType('buy')}>
                申购
            </DialogTrigger>
            <DialogTrigger render={<Button variant="outline" />} onClick={() => setType('sell')}>
                赎回
            </DialogTrigger>
            <DialogTrigger render={<Button variant="outline" />} onClick={() => setType('cash_dividend')}>
                现金分红
            </DialogTrigger>
            <DialogTrigger render={<Button variant="outline" />} onClick={() => setType('dividend_reinvestment')}>
                红利再投
            </DialogTrigger>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md" showCloseButton={false}>
                <DialogHeader>
                    <DialogTitle>记录{action}</DialogTitle>
                    <DialogDescription>{fundName} · {position.fundCode}</DialogDescription>
                </DialogHeader>
                <TradeForm
                    key={type}
                    fund={{ fundCode: position.fundCode, fundName }}
                    initialType={type}
                    submitting={submitting}
                    onRecordTrade={onRecordTrade}
                    onSaved={() => setOpen(false)}
                />
            </DialogContent>
        </Dialog>
    )
}
