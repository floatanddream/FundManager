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

export function localDate() {
    const now = new Date()
    const offset = now.getTimezoneOffset() * 60_000
    return new Date(now.getTime() - offset).toISOString().slice(0, 10)
}

export function formatMoney(value: number) {
    return currency.format(value)
}

function formatAmount(value: number) {
    return amount.format(value)
}

export function formatQuantity(value: number) {
    return quantity.format(value)
}

export function formatProfit(value: number) {
    return `${value > 0 ? '+' : ''}${formatAmount(value)}`
}

export function profitClass(value: number) {
    return value > 0 ? 'profit-positive' : value < 0 ? 'profit-negative' : 'profit-neutral'
}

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

export function displayedFundName(fund: { fundName: string; displayFundName?: string }) {
    return fund.displayFundName ?? fund.fundName
}
