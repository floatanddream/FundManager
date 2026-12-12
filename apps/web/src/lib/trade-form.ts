import type { CreateTradeRequest, TradeType } from '@fundmanager/contracts'

export type TradeDraft = {
    fundCode: string
    fundName: string
    date: string
    shares: string
    nav: string
    fee: string
    dividendAmount: string
}

export type TradeValidationResult = {
    trade: CreateTradeRequest | null
    error: string
}

/**
 * 校验交易表单并转换为 API 使用的数值格式。
 *
 * @param draft 交易表单输入
 * @param type 交易或分红类型
 * @returns 校验后的交易，或可直接展示的错误信息
 */
export function validateTradeDraft(draft: TradeDraft, type: TradeType): TradeValidationResult {
    const fundCode = draft.fundCode.trim()
    const fundName = draft.fundName.trim()

    if (!fundCode || !fundName) {
        return { trade: null, error: '请填写基金代码和基金名称。' }
    }
    if (!isValidDate(draft.date)) {
        return { trade: null, error: type === 'cash_dividend' ? '请选择有效的到账日期。' : '请选择有效的确认日期。' }
    }
    if (type === 'cash_dividend') {
        const dividendAmount = Number(draft.dividendAmount)
        if (!isValidDecimal(draft.dividendAmount, 2) || !Number.isFinite(dividendAmount) || dividendAmount <= 0) {
            return { trade: null, error: '现金分红到账金额必须大于零，最多保留两位小数。' }
        }
        return { trade: { fundCode, fundName, type, date: draft.date, dividendAmount }, error: '' }
    }

    const shares = Number(draft.shares)
    if (!isValidDecimal(draft.shares, 6) || !Number.isFinite(shares) || shares <= 0) {
        return { trade: null, error: '确认份额必须大于零，最多保留六位小数。' }
    }

    if (type === 'dividend_reinvestment') {
        const dividendAmount = Number(draft.dividendAmount)
        if (!isValidDecimal(draft.dividendAmount, 2) || !Number.isFinite(dividendAmount) || dividendAmount <= 0) {
            return { trade: null, error: '红利再投金额必须大于零，最多保留两位小数。' }
        }
        return { trade: { fundCode, fundName, type, date: draft.date, shares, dividendAmount }, error: '' }
    }

    const nav = Number(draft.nav)
    const fee = Number(draft.fee)
    if (!isValidDecimal(draft.nav, 8) || !Number.isFinite(nav) || nav <= 0) {
        return { trade: null, error: '成交单位净值必须大于零，最多保留八位小数。' }
    }
    if (!isValidDecimal(draft.fee, 2) || !Number.isFinite(fee) || fee < 0) {
        return { trade: null, error: '手续费不能小于零，最多保留两位小数。' }
    }

    return { trade: { fundCode, fundName, type, date: draft.date, shares, nav, fee }, error: '' }
}

/** 校验交易日期的格式和日历有效性。 */
export function isValidDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false
    }
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** 交易字段只接受非负十进制数，精度由调用方指定。 */
export function isValidDecimal(value: string, decimalPlaces: number) {
    return new RegExp(`^\\d+(?:\\.\\d{1,${decimalPlaces}})?$`).test(value.trim())
}
