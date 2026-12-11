export type TradeType = 'buy' | 'sell'

export type TradeInput = {
    fundCode: string
    fundName: string
    type: TradeType
    date: string
    shares: number
    nav: number
    fee: number
}

export type TradeDraft = {
    fundCode: string
    fundName: string
    date: string
    shares: string
    nav: string
    fee: string
}

export type TradeValidationResult = {
    trade: TradeInput | null
    error: string
}

/**
 * 校验交易表单并转换为 API 使用的数值格式。
 *
 * @param draft 交易表单输入
 * @param type 申购或赎回
 * @returns 校验后的交易，或可直接展示的错误信息
 */
export function validateTradeDraft(draft: TradeDraft, type: TradeType): TradeValidationResult {
    const fundCode = draft.fundCode.trim()
    const fundName = draft.fundName.trim()
    const shares = Number(draft.shares)
    const nav = Number(draft.nav)
    const fee = Number(draft.fee)

    if (!fundCode || !fundName) {
        return { trade: null, error: '请填写基金代码和基金名称。' }
    }
    if (!isValidDate(draft.date)) {
        return { trade: null, error: '请选择有效的确认日期。' }
    }
    if (!isValidDecimal(draft.shares, 6)) {
        return { trade: null, error: '确认份额最多保留六位小数。' }
    }
    if (!Number.isFinite(shares) || shares <= 0) {
        return { trade: null, error: '确认份额必须大于零。' }
    }
    if (!isValidDecimal(draft.nav, 8)) {
        return { trade: null, error: '成交单位净值最多保留八位小数。' }
    }
    if (!Number.isFinite(nav) || nav <= 0) {
        return { trade: null, error: '成交单位净值必须大于零。' }
    }
    if (!isValidDecimal(draft.fee, 2)) {
        return { trade: null, error: '手续费最多保留两位小数。' }
    }
    if (!Number.isFinite(fee) || fee < 0) {
        return { trade: null, error: '手续费不能小于零。' }
    }

    return {
        trade: {
            fundCode,
            fundName,
            type,
            date: draft.date,
            shares,
            nav,
            fee,
        },
        error: '',
    }
}

function isValidDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false
    }
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function isValidDecimal(value: string, decimalPlaces: number) {
    return new RegExp(`^\\d+(?:\\.\\d{1,${decimalPlaces}})?$`).test(value.trim())
}
