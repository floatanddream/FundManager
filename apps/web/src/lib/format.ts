import type { TradeType } from '@fundmanager/contracts'

const currency = new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
})

const amount = new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
})

const quantity = new Intl.NumberFormat('zh-CN', {
    maximumFractionDigits: 6,
})

export const unitPrice = new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
})

export const percentage = new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
})

/** 以浏览器的本地日期填充交易日期，避免 UTC 日期跨日。 */
export function localDate() {
    const now = new Date()
    const offset = now.getTimezoneOffset() * 60_000
    return new Date(now.getTime() - offset).toISOString().slice(0, 10)
}

/** 以人民币格式显示金额，固定保留两位小数。 */
export function formatMoney(value: number) {
    return currency.format(value)
}

function formatAmount(value: number) {
    return amount.format(value)
}

/** 份额最多显示六位小数，隐藏多余的末尾零。 */
export function formatQuantity(value: number) {
    return quantity.format(value)
}

/** 正盈亏显式显示加号，便于和亏损、零盈亏区分。 */
export function formatProfit(value: number) {
    return `${value > 0 ? '+' : ''}${formatAmount(value)}`
}

/** 为正值、负值和零值返回各自的展示样式。 */
export function profitClass(value: number) {
    return value > 0 ? 'profit-positive' : value < 0 ? 'profit-negative' : 'profit-neutral'
}

/** 按本地日历显示账本日期，无法转换时保留原值。 */
export function formatDate(value: string) {
    const date = new Date(`${value}T00:00:00`)
    if (Number.isNaN(date.getTime())) {
        return value
    }
    return new Intl.DateTimeFormat('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(date)
}

/** 优先显示基金目录名称，目录无匹配时显示交易录入名称。 */
export function displayedFundName(fund: { fundName: string; displayFundName?: string }) {
    return fund.displayFundName ?? fund.fundName
}

/** 将交易类型转换为账本页面统一使用的中文标签。 */
export function tradeTypeLabel(type: TradeType) {
    const labels: Record<TradeType, string> = {
        buy: '申购',
        sell: '赎回',
        cash_dividend: '现金分红',
        dividend_reinvestment: '红利再投',
    }
    return labels[type]
}

/** 北京时间作为查询日期上限，避免境外浏览器按本地时间选择未来日期。 */
export function beijingToday() {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
}
