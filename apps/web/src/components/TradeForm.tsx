import type { CreateTradeRequest, TradeType } from '@fundmanager/contracts'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CircleAlert } from 'lucide-react'
import type { ApiFailure } from '@/api/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DialogClose, DialogFooter } from '@/components/ui/dialog'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { localDate, tradeTypeLabel } from '@/lib/format'
import { validateTradeDraft, type TradeDraft } from '@/lib/trade-form'
import { fundNameQuery } from '@/queries/funds'
import { useSession } from '@/stores/session'

type TradeFields = Omit<TradeDraft, 'fundCode' | 'fundName'>

export type RecordTrade = (trade: CreateTradeRequest, idempotencyKey: string) => Promise<void>

/** 兼容账本自由录入和资产详情固定基金两种模式，同一笔交易重试时保留请求编号。 */
export function TradeForm({ fund, initialType = 'buy', submitting, onRecordTrade, onSaved }: {
    fund?: Pick<TradeDraft, 'fundCode' | 'fundName'>

    initialType?: TradeType

    submitting: boolean

    onRecordTrade: RecordTrade

    onSaved?: () => void
}) {
    const session = useSession((state) => state.session)
    const client = useQueryClient()
    const id = useId()
    const [tradeType, setTradeType] = useState(initialType)
    const [form, setForm] = useState<TradeDraft>(() => ({
        fundCode: fund?.fundCode ?? '',
        fundName: fund?.fundName ?? '',
        date: localDate(),
        shares: '',
        nav: '',
        fee: '0',
        dividendAmount: '',
    }))
    const [submitError, setSubmitError] = useState('')
    const [lastFailedTrade, setLastFailedTrade] = useState<CreateTradeRequest | null>(null)
    const [fundLookupMessage, setFundLookupMessage] = useState('')
    const requestKey = useRef('')
    const submittingRef = useRef(false)
    const fundLookup = useRef<AbortController | null>(null)

    useEffect(() => () => fundLookup.current?.abort(), [])

    function clearSubmitState() {
        requestKey.current = ''
        setLastFailedTrade(null)
        setSubmitError('')
    }

    function updateForm(field: keyof TradeDraft, value: string) {
        setForm((current) => ({ ...current, [field]: value }))
        clearSubmitState()
    }

    function updateFundCode(value: string) {
        const code = value.trim()
        if (code === form.fundCode.trim()) {
            updateForm('fundCode', value)
            return
        }

        fundLookup.current?.abort()
        updateForm('fundCode', value)
        setForm((current) => ({ ...current, fundName: '' }))
        setFundLookupMessage('')
        if (!session || !/^\d{6}$/.test(code)) {
            return
        }

        const controller = new AbortController()
        fundLookup.current = controller
        const timer = window.setTimeout(async () => {
            setFundLookupMessage('正在查询基金名称…')
            try {
                const result = await client.fetchQuery(fundNameQuery(session, code))
                if (!controller.signal.aborted) {
                    updateForm('fundName', result.fundName)
                    setFundLookupMessage('已自动填入基金名称')
                }
            } catch (error) {
                if (!controller.signal.aborted) {
                    const status = (error as ApiFailure).status
                    setFundLookupMessage(status === 404 ? '未查到基金名称，请手动填写' : '暂时无法查询基金名称，请手动填写')
                }
            }
        }, 250)
        controller.signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true })
    }

    async function submitTrade(event?: FormEvent<HTMLFormElement>, retryTrade?: CreateTradeRequest) {
        event?.preventDefault()
        if (submitting || submittingRef.current) {
            return
        }

        let trade = retryTrade
        if (!trade) {
            const validation = validateTradeDraft(fund ? { ...form, ...fund } : form, tradeType)
            if (!validation.trade) {
                setSubmitError(validation.error)
                return
            }
            trade = validation.trade
        }

        fundLookup.current?.abort()
        setFundLookupMessage('')
        submittingRef.current = true
        setSubmitError('')
        requestKey.current ||= crypto.randomUUID()
        try {
            await onRecordTrade(trade, requestKey.current)
            clearSubmitState()
            fundLookup.current?.abort()
            setFundLookupMessage('')
            setForm((current) => ({
                ...current,
                fundCode: '',
                fundName: '',
                shares: '',
                nav: '',
                fee: '0',
                dividendAmount: '',
            }))
            onSaved?.()
        } catch (failure) {
            const { status, message } = failure as ApiFailure
            setLastFailedTrade(status !== undefined && status < 500 ? null : trade)
            setSubmitError(message || '记录交易失败。可以重试上次提交。')
        } finally {
            submittingRef.current = false
        }
    }

    const action = tradeTypeLabel(tradeType)
    const saveButton = <Button type="submit" disabled={submitting}>{submitting ? '正在保存…' : `记录${action}`}</Button>

    return (
        <>
            {fund ? null : (
                <RadioGroup
                    aria-label="交易类型"
                    value={tradeType}
                    className="trade-segment"
                    disabled={submitting}
                    onValueChange={(value) => {
                        if (value === 'buy' || value === 'sell'
                            || value === 'cash_dividend' || value === 'dividend_reinvestment') {
                            setTradeType(value)
                            clearSubmitState()
                        }
                    }}
                >
                    <label className={`trade-option ${tradeType === 'buy' ? 'selected' : ''}`}>
                        <RadioGroupItem value="buy" />
                        <span>申购</span>
                    </label>
                    <label className={`trade-option ${tradeType === 'sell' ? 'selected' : ''}`}>
                        <RadioGroupItem value="sell" />
                        <span>赎回</span>
                    </label>
                    <label className={`trade-option ${tradeType === 'cash_dividend' ? 'selected' : ''}`}>
                        <RadioGroupItem value="cash_dividend" />
                        <span>现金分红</span>
                    </label>
                    <label className={`trade-option ${tradeType === 'dividend_reinvestment' ? 'selected' : ''}`}>
                        <RadioGroupItem value="dividend_reinvestment" />
                        <span>红利再投</span>
                    </label>
                </RadioGroup>
            )}
            <form className={fund ? 'space-y-4' : 'trade-form'} onSubmit={(event) => void submitTrade(event)}>
                <fieldset
                    disabled={submitting}
                    className={fund ? 'grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2' : 'field-grid min-w-0'}
                >
                    {fund ? null : (
                        <>
                            <div className="form-field">
                                <label htmlFor={id + '-fund-code'}>基金代码</label>
                                <Input
                                    id={id + '-fund-code'}
                                    value={form.fundCode}
                                    onChange={(event) => updateFundCode(event.target.value)}
                                    placeholder="例如 001557"
                                    autoComplete="off"
                                    required
                                />
                            </div>
                            <div className="form-field">
                                <label htmlFor={id + '-fund-name'}>基金名称</label>
                                <Input
                                    id={id + '-fund-name'}
                                    value={form.fundName}
                                    onChange={(event) => {
                                        fundLookup.current?.abort()
                                        setFundLookupMessage('')
                                        updateForm('fundName', event.target.value)
                                    }}
                                    aria-describedby={id + '-name-status'}
                                    placeholder="可自动填入，也可手动填写"
                                    autoComplete="off"
                                    required
                                />
                                <span id={id + '-name-status'} role="status" className="text-xs text-muted-foreground">
                                    {fundLookupMessage}
                                </span>
                            </div>
                        </>
                    )}
                    <TradeFieldInputs fields={form} type={tradeType} onChange={updateForm} />
                </fieldset>
                {submitError ? (
                    <div className="form-error" role="alert">
                        <CircleAlert aria-hidden="true" size={17} />
                        <span>{submitError}</span>
                        {lastFailedTrade ? (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void submitTrade(undefined, lastFailedTrade)}
                                disabled={submitting}
                            >
                                使用同一请求编号重试
                            </Button>
                        ) : null}
                    </div>
                ) : null}
                {fund ? (
                    <DialogFooter>
                        <DialogClose render={<Button type="button" variant="outline" disabled={submitting} />}>
                            取消
                        </DialogClose>
                        {saveButton}
                    </DialogFooter>
                ) : (
                    <div className="trade-form-footer">
                        <span>{tradeType === 'cash_dividend'
                            ? '填写平台确认的分红实到账金额'
                            : tradeType === 'dividend_reinvestment'
                                ? '填写平台确认的新增份额与实际转投金额'
                                : '金额由确认份额、单位净值与手续费计算'}</span>
                        {saveButton}
                    </div>
                )}
            </form>
        </>
    )
}

/** 新增和修正交易共用成交字段，分红时按对应类型展示金额和份额。 */
export function TradeFieldInputs({ fields, type, onChange }: {
    fields: TradeFields

    type: TradeType

    onChange: (field: keyof TradeFields, value: string) => void
}) {
    const id = useId()
    const isDividend = type === 'cash_dividend' || type === 'dividend_reinvestment'

    return (
        <>
            <div className="form-field">
                <label htmlFor={id + '-date'}>{type === 'cash_dividend' ? '到账日期' : '确认日期'}</label>
                <Input
                    id={id + '-date'}
                    type="date"
                    value={fields.date}
                    onChange={(event) => onChange('date', event.target.value)}
                    required
                />
            </div>
            {type !== 'cash_dividend' ? (
                <div className="form-field">
                    <label htmlFor={id + '-shares'}>
                        {type === 'dividend_reinvestment' ? '确认新增份额' : '确认份额'}
                    </label>
                    <Input
                        id={id + '-shares'}
                        type="number"
                        min="0.000001"
                        step="0.000001"
                        inputMode="decimal"
                        value={fields.shares}
                        onChange={(event) => onChange('shares', event.target.value)}
                        placeholder="0.000000"
                        required
                    />
                </div>
            ) : null}
            {isDividend ? (
                <div className="form-field">
                    <label htmlFor={id + '-dividend-amount'}>
                        {type === 'cash_dividend' ? '分红实到账金额' : '实际转投金额'}
                    </label>
                    <Input
                        id={id + '-dividend-amount'}
                        type="number"
                        min="0.01"
                        step="0.01"
                        inputMode="decimal"
                        value={fields.dividendAmount}
                        onChange={(event) => onChange('dividendAmount', event.target.value)}
                        placeholder="0.00"
                        required
                    />
                </div>
            ) : (
                <>
                    <div className="form-field">
                        <label htmlFor={id + '-nav'}>成交单位净值</label>
                        <Input
                            id={id + '-nav'}
                            type="number"
                            min="0.00000001"
                            step="0.00000001"
                            inputMode="decimal"
                            value={fields.nav}
                            onChange={(event) => onChange('nav', event.target.value)}
                            placeholder="0.00000000"
                            required
                        />
                    </div>
                    <div className="form-field">
                        <label htmlFor={id + '-fee'}>手续费</label>
                        <Input
                            id={id + '-fee'}
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={fields.fee}
                            onChange={(event) => onChange('fee', event.target.value)}
                            required
                        />
                    </div>
                </>
            )}
        </>
    )
}
