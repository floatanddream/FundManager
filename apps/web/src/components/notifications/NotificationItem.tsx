import type { AlertNotification } from '@fundmanager/contracts'
import { ChevronDown, CircleDollarSign, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { navigate } from '@/app/routes'
import { Button } from '@/components/ui/button'
import { conditionLabels, frequencyLabels } from '@/lib/alert-form'
import { formatMoney, formatQuantity, profitClass, unitPrice } from '@/lib/format'

const timeFormat = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const percentFormat = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 4 })

function formatValue(value: number, nav: boolean) {
    return nav ? unitPrice.format(value) : percentFormat.format(value) + '%'
}

/** 展示触发时保存的依据，后续持仓和规则变化不会改写消息。 */
export function NotificationItem({ item, expanded, onToggle, onNavigate }: {
    item: AlertNotification

    expanded: boolean

    onToggle: () => void

    onNavigate: () => void
}) {
    const navRule = item.condition === 'navBelow' || item.condition === 'navAbove'
    const loss = item.condition === 'holdingLoss'
    const down = item.condition === 'navBelow' || item.condition === 'dailyDrop' || item.condition === 'relativeDrop'
    const Icon = loss ? Wallet : navRule ? CircleDollarSign : down ? TrendingDown : TrendingUp
    const actual = navRule ? item.actualValue : Math.abs(item.actualValue)
    return (
        <article className="rounded-xl border bg-card">
            <Button type="button" variant="ghost"
                className="h-auto w-full items-start justify-start gap-3 rounded-xl p-3 text-left whitespace-normal"
                aria-expanded={expanded} onClick={onToggle}>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-primary">
                    <Icon aria-hidden="true" size={18} />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="flex items-start gap-2">
                        <strong className="min-w-0 flex-1 break-words text-sm">{item.fundName}</strong>
                        {!expanded && !item.readAt && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="未读" />}
                    </span>
                    <span className={`mt-1 block text-sm ${profitClass(down || loss ? -actual : actual)}`}>
                        {conditionLabels[item.condition]} {formatValue(actual, navRule)}
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                        {item.fundCode} · {timeFormat.format(new Date(item.triggeredAt))}
                    </span>
                </span>
                <ChevronDown aria-hidden="true" size={16} className={expanded ? 'rotate-180' : ''} />
            </Button>
            {expanded && (
                <div className="flex flex-col gap-2 border-t px-3 py-3 text-sm">
                    <p className="text-xs text-muted-foreground">
                        {item.source === 'estimate' ? '盘中估值，仅供参考' : '确认净值'} · {frequencyLabels[item.frequency]}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                        <span className="text-muted-foreground">设定阈值</span><span>{formatValue(item.threshold, navRule)}</span>
                        <span className="text-muted-foreground">触发净值</span><span>{unitPrice.format(item.snapshot.nav)}</span>
                        {item.baselineValue !== null && !(loss && item.snapshot.cost !== null) && <>
                            <span className="text-muted-foreground">{loss ? '持仓成本' : '计算基准'}</span>
                            <span>{loss ? formatMoney(item.baselineValue) : unitPrice.format(item.baselineValue)}</span>
                        </>}
                        {item.snapshot.shares !== null && <>
                            <span className="text-muted-foreground">持有份额</span><span>{formatQuantity(item.snapshot.shares)}</span>
                        </>}
                        {item.snapshot.cost !== null && <>
                            <span className="text-muted-foreground">持仓成本</span><span>{formatMoney(item.snapshot.cost)}</span>
                        </>}
                        {item.snapshot.value !== null && <>
                            <span className="text-muted-foreground">持仓市值</span><span>{formatMoney(item.snapshot.value)}</span>
                        </>}
                        {item.snapshot.baselineAt && <>
                            <span className="text-muted-foreground">基准时间</span>
                            <span>{item.snapshot.baselineAt.length === 10 ? item.snapshot.baselineAt
                                : timeFormat.format(new Date(item.snapshot.baselineAt))}</span>
                        </>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                        行情时间 · {item.marketTime.length === 10 ? item.marketTime : timeFormat.format(new Date(item.marketTime))}
                    </p>
                    <Button variant="outline" size="sm" className="self-start" onClick={() => {
                        navigate({ page: 'alerts', fundCode: item.fundCode })
                        onNavigate()
                    }}>查看基金预警</Button>
                </div>
            )}
        </article>
    )
}
