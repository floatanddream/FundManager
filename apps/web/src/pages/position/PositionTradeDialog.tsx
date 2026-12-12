import { tradeOptions } from '@/components/trade-options'
import { useRef, useState } from 'react'
import { Menu } from '@base-ui/react/menu'
import { ChevronDown, Coins } from 'lucide-react'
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
    const dividendTrigger = useRef<HTMLButtonElement>(null)
    const isDividend = type === 'cash_dividend' || type === 'dividend_reinvestment'
    const action = tradeTypeLabel(type)
    const fundName = displayedFundName(position)

    return (
        <Dialog open={open} onOpenChange={(nextOpen) => {
            if (!submitting) {
                setOpen(nextOpen)
            }
        }}>
            {tradeOptions.filter(({ type }) => type === 'buy' || type === 'sell').map(({ type, icon: Icon }) => (
                <DialogTrigger key={type} render={<Button variant="outline" />} onClick={() => setType(type)}>
                    <Icon aria-hidden="true" />{tradeTypeLabel(type)}
                </DialogTrigger>
            ))}
            <Menu.Root>
                <Menu.Trigger ref={dividendTrigger} render={<Button variant="outline" />}>
                    <Coins aria-hidden="true" />分红<ChevronDown aria-hidden="true" />
                </Menu.Trigger>
                <Menu.Portal>
                    <Menu.Positioner sideOffset={6} className="z-50">
                        <Menu.Popup className="min-w-36 rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg">
                            {tradeOptions.filter(({ type }) => type === 'cash_dividend' || type === 'dividend_reinvestment')
                                .map(({ type, icon: Icon }) => (
                                    <Menu.Item key={type}
                                        className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm
                                            outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                                        onClick={() => {
                                            setType(type)
                                            setOpen(true)
                                        }}>
                                        <Icon aria-hidden="true" size={16} />{tradeTypeLabel(type)}
                                    </Menu.Item>
                                ))}
                        </Menu.Popup>
                    </Menu.Positioner>
                </Menu.Portal>
            </Menu.Root>
            <DialogContent finalFocus={isDividend ? dividendTrigger : undefined}
                className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md" showCloseButton={false}>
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
