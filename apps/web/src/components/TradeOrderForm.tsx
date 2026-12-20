import { Alert } from '@/components/ui/alert'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import { Field, FieldLabel } from '@/components/ui/field'
import type { ConfirmTradeOrderRequest, CreateTradeOrderRequest, TradeOrderResponse } from '@fundmanager/contracts'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import type { ApiFailure } from '@/api/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { displayedFundName, formatMoney, formatQuantity, localDate } from '@/lib/format'
import { fundNameQuery } from '@/queries/funds'
import { useSession } from '@/stores/session'
import { isValidDate, isValidDecimal } from '@/lib/trade-form'
import type { CreateOrder, ConfirmOrder } from '@/components/trade-orders'

/** 提交待确认申购或赎回，基金详情页可复用当前基金信息。 */
export function TradeOrderForm({
    fundCode: fixedFundCode, fundName: fixedFundName, availableShares, fixedType, submitting, onCreate, onSaved,
}: {
    fixedType?: 'buy' | 'sell'
    onSaved?: () => void
    fundCode?: string
    fundName?: string
    availableShares?: number
    submitting: boolean
    onCreate: CreateOrder
}) {
    const session = useSession((state) => state.session)
    const queryClient = useQueryClient()
    const id = useId()
    const [selectedType, setType] = useState<'buy' | 'sell'>('buy')
    const type = fixedType ?? selectedType
    const [fundCode, setFundCode] = useState(fixedFundCode ?? '')
    const [fundName, setFundName] = useState(fixedFundName ?? '')
    const [date, setDate] = useState(localDate())
    const [expectedDate, setExpectedDate] = useState('')
    const [value, setValue] = useState('')
    const [nameStatus, setNameStatus] = useState('')
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)
    const requestKey = useRef('')
    const lookupController = useRef<AbortController | null>(null)
    const currentCode = useRef(fundCode)
    const busy = submitting || saving

    useEffect(() => () => lookupController.current?.abort(), [])

    async function lookupFund(input: string) {
        const code = input.trim()
        lookupController.current?.abort()
        const controller = new AbortController()
        lookupController.current = controller
        setFundCode(input)
        currentCode.current = input
        setFundName('')
        setNameStatus('')
        requestKey.current = ''
        setError('')
        if (!session || !/^\d{6}$/.test(code)) return
        setNameStatus('正在查询基金名称…')
        try {
            const result = await queryClient.fetchQuery(fundNameQuery(session, code))
            if (controller.signal.aborted || currentCode.current.trim() !== code) return
            setFundName(result.fundName)
            setNameStatus('已自动填入基金名称')
        } catch (failure) {
            if (controller.signal.aborted || currentCode.current.trim() !== code) return
            setNameStatus((failure as ApiFailure).status === 404 ? '未查到基金名称，请检查代码' : '暂时无法查询基金名称')
        }
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const amount = Number(value)
        const decimals = type === 'buy' ? 2 : 6
        const validValue = isValidDecimal(value, decimals) && Number.isFinite(amount) && amount > 0
        if (!/^\d{6}$/.test(fixedFundCode ?? fundCode.trim()) || !(fixedFundName ?? fundName.trim())) {
            setError('请填写有效的基金代码和名称。')
            return
        }
        if (!validValue) {
            setError(type === 'buy' ? '申购金额须大于零，最多保留两位小数。' : '赎回份额须大于零，最多保留六位小数。')
            return
        }
        if (type === 'sell' && availableShares !== undefined && amount > availableShares) {
            setError('赎回份额不能超过可用份额。')
            return
        }
        if (!isValidDate(date) || (expectedDate && !isValidDate(expectedDate))) {
            setError('请填写有效的申请日期和预计确认日期。')
            return
        }
        if (expectedDate && expectedDate < date) {
            setError('预计确认日期不能早于申请日期。')
            return
        }
        const common = {
            fundCode: fixedFundCode ?? fundCode.trim(),
            fundName: fixedFundName ?? fundName.trim(),
            date,
            ...(expectedDate ? { expectedDate } : {}),
        }
        const order: CreateTradeOrderRequest = type === 'buy'
            ? { ...common, type, amount }
            : { ...common, type, shares: amount }
        setError('')
        setSaving(true)
        requestKey.current ||= crypto.randomUUID()
        try {
            await onCreate(order, requestKey.current)
            requestKey.current = ''
            setValue('')
            setDate(localDate())
            setExpectedDate('')
            onSaved?.()
        } catch (failure) {
            setError((failure as ApiFailure).message || '提交交易申请失败。')
        } finally {
            setSaving(false)
        }
    }

    return (
        <form className={fixedType ? 'space-y-4' : 'space-y-4 rounded-lg border p-4'} onSubmit={(event) => void submit(event)}>
            {!fixedType && <div className="flex flex-wrap items-center justify-between gap-3">
                <div><strong>记录待确认申请</strong>
                    {type === 'sell' && availableShares !== undefined
                        ? <p className="text-xs text-muted-foreground">当前可用份额 {formatQuantity(availableShares)}</p>
                        : null}
                </div>
                <RadioGroup aria-label="申请类型" value={type} className="trade-segment" disabled={busy}
                    onValueChange={(next) => {
                        if (next === 'buy' || next === 'sell') {
                            setType(next)
                            setValue('')
                            setError('')
                            requestKey.current = ''
                        }
                    }}>
                    <Label className={'trade-option ' + (type === 'buy' ? 'selected' : '')}>
                        <RadioGroupItem value="buy" /><span>申购</span>
                    </Label>
                    <Label className={'trade-option ' + (type === 'sell' ? 'selected' : '')}>
                        <RadioGroupItem value="sell" /><span>赎回</span>
                    </Label>
                </RadioGroup>
            </div>}
            <fieldset disabled={busy} className={fixedType ? 'grid min-w-0 gap-3 sm:grid-cols-2'
                : 'grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4'}>
                {!fixedFundCode ? <>
                    <OrderField id={id + '-code'} label="基金代码">
                        <Input id={id + '-code'} value={fundCode} onChange={(event) => void lookupFund(event.target.value)}
                            placeholder="例如 001557" inputMode="numeric" required />
                    </OrderField>
                    <OrderField id={id + '-name'} label="基金名称">
                        <Input id={id + '-name'} value={fundName} onChange={(event) => {
                            lookupController.current?.abort()
                            setFundName(event.target.value)
                            requestKey.current = ''
                            setError('')
                        }}
                            placeholder="自动填入，也可手动填写" required />
                        <span className="text-xs text-muted-foreground" role="status">{nameStatus}</span>
                    </OrderField>
                </> : null}
                <OrderField id={id + '-date'} label="申请日期">
                    <DatePicker id={id + '-date'} value={date} onChange={(next) => {
                        setDate(next)
                        requestKey.current = ''
                        setError('')
                    }} />
                </OrderField>
                <OrderField id={id + '-expected'} label="预计确认日期（选填）">
                    <DatePicker id={id + '-expected'} min={date} value={expectedDate} clearable
                        onChange={(next) => {
                            setExpectedDate(next)
                            requestKey.current = ''
                            setError('')
                        }} />
                </OrderField>
                <OrderField id={id + '-value'} label={type === 'buy' ? '申请金额' : '申请赎回份额'}>
                    <Input id={id + '-value'} type="number" min={type === 'buy' ? '0.01' : '0.000001'}
                        step={type === 'buy' ? '0.01' : '0.000001'} inputMode="decimal" value={value}
                        onChange={(event) => {
                            setValue(event.target.value)
                            requestKey.current = ''
                            setError('')
                        }} placeholder={type === 'buy' ? '0.00' : '0.000000'}
                        required />
                </OrderField>
            </fieldset>
            {error ? <Alert variant="destructive" className="form-error"><CircleAlert aria-hidden="true" size={17} />{error}</Alert> : null}
            <div className="flex justify-end">
                <Button type="submit" disabled={busy}>{busy ? '正在提交…' : '记录申请'}</Button>
            </div>
        </form>
    )
}

function OrderField({ id, label, children }: { id: string; label: string; children: ReactNode }) {
    return <Field className="form-field"><FieldLabel htmlFor={id}>{label}</FieldLabel>{children}</Field>
}

/** 赎回沿用申请份额，申购按平台确认单填写实际新增份额。 */
export function ConfirmOrderDialog({ order, submitting, onConfirm }: {
    order: TradeOrderResponse
    submitting: boolean
    onConfirm: ConfirmOrder
}) {
    const id = useId()
    const [open, setOpen] = useState(false)
    const [date, setDate] = useState(localDate())
    const [shares, setShares] = useState('')
    const [nav, setNav] = useState('')
    const [fee, setFee] = useState('0')
    const [error, setError] = useState('')

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const navValue = Number(nav)
        const feeValue = Number(fee)
        const shareValue = Number(shares)
        if (date < order.date || !isValidDate(date) || !isValidDecimal(nav, 8) || navValue <= 0 || !isValidDecimal(fee, 2)) {
            setError('请填写有效的确认日期、成交净值和手续费。')
            return
        }
        if (order.type === 'buy' && (!isValidDecimal(shares, 6) || shareValue <= 0)) {
            setError('申购确认份额须大于零，最多保留六位小数。')
            return
        }
        setError('')
        try {
            const confirmation: ConfirmTradeOrderRequest = {
                date, nav: navValue, fee: feeValue,
                ...(order.type === 'buy' ? { shares: shareValue } : {}),
            }
            await onConfirm(order.id, confirmation)
            setOpen(false)
        } catch (failure) {
            setError((failure as ApiFailure).message || '确认交易失败。')
        }
    }

    return (
        <Dialog open={open} onOpenChange={(nextOpen) => { if (!submitting) setOpen(nextOpen) }}>
            <Button type="button" size="sm" disabled={submitting} onClick={() => setOpen(true)}>录入确认单</Button>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto" showCloseButton={false}>
                <DialogHeader>
                    <DialogTitle>确认{order.type === 'buy' ? '申购' : '赎回'}</DialogTitle>
                    <DialogDescription>{displayedFundName(order)} · {order.type === 'sell'
                        ? '按申请的 ' + formatQuantity(order.shares) + ' 份确认'
                        : '申请金额 ' + formatMoney(order.amount)}</DialogDescription>
                </DialogHeader>
                <form className="space-y-4" onSubmit={(event) => void submit(event)}>
                    <fieldset disabled={submitting} className="grid gap-3">
                        <OrderField id={id + '-date'} label="实际确认日期">
                            <DatePicker id={id + '-date'} min={order.date} value={date} onChange={setDate} />
                        </OrderField>
                        {order.type === 'buy' ? <OrderField id={id + '-shares'} label="确认份额">
                            <Input id={id + '-shares'} type="number" min="0.000001" step="0.000001"
                                value={shares} onChange={(event) => setShares(event.target.value)} required />
                        </OrderField> : null}
                        <OrderField id={id + '-nav'} label="成交单位净值">
                            <Input id={id + '-nav'} type="number" min="0.00000001" step="0.00000001"
                                value={nav} onChange={(event) => setNav(event.target.value)} required />
                        </OrderField>
                        <OrderField id={id + '-fee'} label="实际手续费">
                            <Input id={id + '-fee'} type="number" min="0" step="0.01"
                                value={fee} onChange={(event) => setFee(event.target.value)} required />
                        </OrderField>
                    </fieldset>
                    {error ? <Alert variant="destructive" className="form-error">
                        <CircleAlert aria-hidden="true" size={17} />{error}
                    </Alert> : null}
                    <DialogFooter>
                        <DialogClose render={<Button type="button" variant="outline" disabled={submitting} />}>取消</DialogClose>
                        <Button type="submit" disabled={submitting}>{submitting ? '正在确认…' : '确认并记账'}</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
