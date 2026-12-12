import type { CreateTradeRequest } from '@fundmanager/contracts'
import type { Position, Quote, Trade } from './types.js'

// 份额保留六位，净值保留八位。两者相乘后除以 10^12 即得到以分为单位的金额。
const amountDivisor = 1_000_000_000_000n

// 将带小数的数值转换为指定精度的整数刻度。
function scaledInteger(value: number, decimals: number): bigint {
    return BigInt(value.toFixed(decimals).replace('.', ''))
}

// 两个非负整数相除，恰好半分时向上取整。
function roundedRatio(numerator: bigint, denominator: bigint): bigint {
    return (2n * numerator + denominator) / (2n * denominator)
}

// 计算份额乘以净值后的分金额。
function marketValueInCents(units: bigint, nav: number): bigint {
    return roundedRatio(units * scaledInteger(nav, 8), amountDivisor)
}

/**
 * 用预估净值计算当前持仓的盘中参考值，沿用确认估值的四舍五入规则。
 *
 * @param position 当前基金持仓的份额和成本
 * @param nav 上游给出的预估单位净值
 * @returns 预估市值和按当前持仓成本计算的预估盈亏
 */
export function calculateIntradayValuation(position: Pick<Position, 'shares' | 'cost'>, nav: number) {
    const valueCents = marketValueInCents(scaledInteger(position.shares, 6), nav)
    return {
        value: Number(valueCents) / 100,
        holdingProfit: Number(valueCents - scaledInteger(position.cost, 2)) / 100
    }
}

/**
 * 计算交易的实付或实收金额。
 *
 * @param trade 交易记录
 * @returns 以分为单位的对外现金流金额，红利再投为零
 */
export function cashAmountInCents(trade: CreateTradeRequest): bigint {
    if (trade.type === 'cash_dividend') {
        return scaledInteger(trade.dividendAmount, 2)
    }
    if (trade.type === 'dividend_reinvestment') {
        return 0n
    }
    const amount = marketValueInCents(scaledInteger(trade.shares, 6), trade.nav)
    const fee = scaledInteger(trade.fee, 2)
    return trade.type === 'buy' ? amount + fee : amount - fee
}

/**
 * 根据交易和最近净值计算基金持仓。
 *
 * @remarks 采用加权平均成本，手工交易净值仅作为本账本估值回退。
 * @param trades 同一基金的交易记录
 * @param quote 最近确认净值，不存在时使用最近一笔申购或赎回净值
 * @param onBalance 对账时接收每笔有效交易之后的份额和成本
 * @returns 当前持仓与已实现盈亏
 */
export function calculatePosition(
    trades: Trade[],
    quote: Quote | null,
    onBalance?: (trade: Trade, shares: number, cost: number) => void
): Position {
    if (trades.length === 0) {
        throw new Error('至少需要一笔交易才能计算持仓')
    }

    const orderedTrades = [...trades].sort((left, right) => {
        const dateOrder = left.date.localeCompare(right.date)
        return dateOrder === 0 ? left.createdAt.localeCompare(right.createdAt) : dateOrder
    })

    const firstTrade = orderedTrades[0]
    let units = 0n
    let costCents = 0n
    let realizedCents = 0n
    let nav = quote?.nav
    let navDate = quote?.navDate

    for (const trade of orderedTrades) {
        if (trade.type === 'cash_dividend') {
            realizedCents += scaledInteger(trade.dividendAmount, 2)
        } else if (trade.type === 'dividend_reinvestment') {
            units += scaledInteger(trade.shares, 6)
            const amount = scaledInteger(trade.dividendAmount, 2)
            costCents += amount
            realizedCents += amount
        } else {
            if (!quote) {
                nav = trade.nav
                navDate = trade.date
            }
            const tradeUnits = scaledInteger(trade.shares, 6)
            const cashCents = cashAmountInCents(trade)
            if (trade.type === 'buy') {
                units += tradeUnits
                costCents += cashCents
            } else {
                if (tradeUnits > units) {
                    throw new Error(`卖出份额超过可用份额，基金代码 ${trade.fundCode}`)
                }
                const soldCostCents = roundedRatio(costCents * tradeUnits, units)
                units -= tradeUnits
                costCents -= soldCostCents
                realizedCents += cashCents - soldCostCents
            }
        }
        onBalance?.(trade, Number(units) / 1_000_000, Number(costCents) / 100)
    }

    const latestTrade = orderedTrades[orderedTrades.length - 1]
    if (nav === undefined || navDate === undefined) {
        throw new Error('当前基金账本缺少可用于估值的净值或净值日期')
    }
    const navSource = quote ? 'confirmed' : 'trade'
    const valueCents = marketValueInCents(units, nav)

    return {
        fundCode: firstTrade.fundCode,
        fundName: latestTrade.fundName,
        shares: Number(units) / 1_000_000,
        cost: Number(costCents) / 100,
        nav,
        navDate,
        value: Number(valueCents) / 100,
        holdingProfit: Number(valueCents - costCents) / 100,
        realizedProfit: Number(realizedCents) / 100,
        navSource
    }
}

/**
 * 计算账本中每只基金的持仓，保留已清仓基金的已实现盈亏。
 *
 * @param trades 当前账本的全部交易
 * @param quotes 按基金代码索引的确认净值
 * @returns 按交易首次出现顺序排列的持仓列表
 */
export function calculatePositions(trades: Trade[], quotes: Map<string, Quote>): Position[] {
    const tradesByFund = new Map<string, Trade[]>()

    for (const trade of trades) {
        const fundTrades = tradesByFund.get(trade.fundCode) ?? []
        fundTrades.push(trade)
        tradesByFund.set(trade.fundCode, fundTrades)
    }

    return [...tradesByFund.entries()].map(([fundCode, fundTrades]) => {
        return calculatePosition(fundTrades, quotes.get(fundCode) ?? null)
    })
}
