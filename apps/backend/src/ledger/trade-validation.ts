import type { CreateTradeRequest } from '@fundmanager/contracts'
import { hasAtMostDecimals } from './precision.js'

export const tradeBodySchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
        fundCode: { type: 'string', minLength: 1, maxLength: 20, pattern: '^[0-9A-Za-z]+$' },
        fundName: { type: 'string', minLength: 1, maxLength: 120 },
        type: { type: 'string', enum: ['buy', 'sell', 'cash_dividend', 'dividend_reinvestment'] },
        date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
        shares: { type: 'number', exclusiveMinimum: 0, maximum: 100000000 },
        nav: { type: 'number', exclusiveMinimum: 0, maximum: 100000 },
        fee: { type: 'number', minimum: 0, maximum: 1000000000 },
        dividendAmount: { type: 'number', exclusiveMinimum: 0, maximum: 1000000000 }
    },
    allOf: [
        { required: ['fundCode', 'fundName', 'type', 'date'] },
        {
            if: { properties: { type: { enum: ['buy', 'sell'] } } },
            then: { required: ['shares', 'nav', 'fee'], not: { required: ['dividendAmount'] } }
        },
        {
            if: { properties: { type: { const: 'cash_dividend' } } },
            then: {
                required: ['dividendAmount'],
                not: { anyOf: [{ required: ['shares'] }, { required: ['nav'] }, { required: ['fee'] }] }
            }
        },
        {
            if: { properties: { type: { const: 'dividend_reinvestment' } } },
            then: {
                required: ['shares', 'dividendAmount'],
                not: { anyOf: [{ required: ['nav'] }, { required: ['fee'] }] }
            }
        }
    ]
} as const

export const tradeResponseSchema = {
    type: 'object',
    required: ['id', 'fundCode', 'fundName', 'type', 'date', 'cashAmount', 'createdAt'],
    properties: {
        id: { type: 'string' },
        voided: { type: 'boolean' },
        version: { type: 'integer' },
        fundCode: { type: 'string' },
        fundName: { type: 'string' },
        type: { type: 'string', enum: ['buy', 'sell', 'cash_dividend', 'dividend_reinvestment'] },
        date: { type: 'string' },
        shares: { type: 'number' },
        nav: { type: 'number' },
        fee: { type: 'number' },
        dividendAmount: { type: 'number' },
        cashAmount: { type: 'number' },
        createdAt: { type: 'string' }
    }
} as const

/** 在请求结构校验后检查日历日期、交易专属字段及各项数值精度。 */
export function validateTradePrecision(trade: CreateTradeRequest): string | null {
    const tradeDate = new Date(`${trade.date}T00:00:00.000Z`)
    if (Number.isNaN(tradeDate.getTime()) || tradeDate.toISOString().slice(0, 10) !== trade.date) {
        return '交易日期无效'
    }

    if (trade.type === 'buy' || trade.type === 'sell') {
        if (trade.dividendAmount !== undefined) {
            return '申购或赎回不能填写分红金额'
        }
        if (!hasAtMostDecimals(trade.shares, 6)) {
            return '份额最多支持 6 位小数'
        }
        if (!hasAtMostDecimals(trade.nav, 8)) {
            return '净值最多支持 8 位小数'
        }
        if (!hasAtMostDecimals(trade.fee, 2)) {
            return '手续费最多支持 2 位小数'
        }
    } else if (trade.type === 'cash_dividend') {
        if (trade.shares !== undefined || trade.nav !== undefined || trade.fee !== undefined) {
            return '现金分红只填写实际到账金额'
        }
        if (!hasAtMostDecimals(trade.dividendAmount, 2)) {
            return '分红金额最多支持 2 位小数'
        }
    } else {
        if (trade.nav !== undefined || trade.fee !== undefined) {
            return '红利再投只填写确认份额和转投金额'
        }
        if (!hasAtMostDecimals(trade.shares, 6)) {
            return '份额最多支持 6 位小数'
        }
        if (!hasAtMostDecimals(trade.dividendAmount, 2)) {
            return '分红金额最多支持 2 位小数'
        }
    }

    return null
}
