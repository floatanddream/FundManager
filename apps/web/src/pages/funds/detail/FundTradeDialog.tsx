import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import type { FundDetailResponse } from '@fundmanager/contracts'
import { TradeForm, type RecordTrade } from '@/components/TradeForm'
import { TradeOrderForm } from '@/components/TradeOrderForm'
import type { CreateOrder } from '@/components/trade-orders'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatQuantity } from '@/lib/format'

export interface FundTradeActions {
    availableShares?: number    //扣除待确认赎回后的可用份额(非必填)

    submitting: boolean    //账本正在提交交易(必填)

    onRecordTrade: RecordTrade    //保存已确认交易(必填)

    onCreateOrder: CreateOrder    //保存待确认申请(必填)
}

/** 固定基金和交易方向，按销售平台的确认状态选择记账表单。 */
export function FundTradeDialog({ type, fund, status, availableShares, submitting, onRecordTrade, onCreateOrder }: FundTradeActions & {
    type: 'buy' | 'sell'

    fund: FundDetailResponse['basic']

    status: FundDetailResponse['status']
}) {
    const [open, setOpen] = useState(false)
    const buying = type === 'buy'
    const action = buying ? '申购' : '赎回'
    const Icon = buying ? Plus : Minus
    const restriction = status?.tradingStatus?.find((item) => item.includes(action) && /暂停|限制|限额|关闭/.test(item))
    const { fundCode, fundName } = fund

    function close() {
        setOpen(false)
    }

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!submitting) setOpen(next) }}>
            <DialogTrigger render={<Button variant={buying ? 'default' : 'outline'} disabled={submitting} />}>
                <Icon aria-hidden />{action}
            </DialogTrigger>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md" showCloseButton={!submitting}>
                <DialogHeader>
                    <DialogTitle>记录{action}</DialogTitle>
                    <DialogDescription>{fundName} · {fundCode}，仅记账，不会向平台下单。</DialogDescription>
                </DialogHeader>
                {restriction && <p className="text-sm text-amber-500">平台显示{restriction}，仍可补录历史交易。</p>}
                {!buying && availableShares !== undefined && (
                    <p className="text-sm text-muted-foreground">可用份额 {formatQuantity(availableShares)}</p>
                )}
                <Tabs defaultValue="confirmed" className="gap-4">
                    <TabsList aria-label="交易确认状态" className="segmented-tabs">
                        <TabsTrigger value="confirmed" disabled={submitting}>已确认</TabsTrigger>
                        <TabsTrigger value="pending" disabled={submitting}>待确认</TabsTrigger>
                    </TabsList>
                    <TabsContent value="confirmed" keepMounted>
                        <TradeForm fund={{ fundCode, fundName }} initialType={type} submitting={submitting}
                            onRecordTrade={onRecordTrade} onSaved={close} />
                    </TabsContent>
                    <TabsContent value="pending" keepMounted>
                        <p className="mb-4 text-sm text-muted-foreground">平台确认后，请到交易账本手动确认这笔申请。</p>
                        <TradeOrderForm fundCode={fundCode} fundName={fundName} fixedType={type} availableShares={availableShares}
                            submitting={submitting} onCreate={onCreateOrder} onSaved={close} />
                    </TabsContent>
                </Tabs>
            </DialogContent>
        </Dialog>
    )
}
