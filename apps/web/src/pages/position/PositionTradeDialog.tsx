import { useState } from 'react'
import type { Position } from '@/api/ledger'
import { TradeForm, type RecordTrade } from '@/components/TradeForm'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { displayedFundName } from '@/lib/format'
import type { TradeType } from '@/lib/trade-form'

/** 根据入口确定交易类型，保存成功后关闭弹窗。 */
export function PositionTradeDialog({ position, submitting, onRecordTrade }: {
    position: Position

    submitting: boolean

    onRecordTrade: RecordTrade
}) {
    const [open, setOpen] = useState(false)
    const [type, setType] = useState<TradeType>('buy')
    const action = type === 'buy' ? '申购' : '赎回'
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
