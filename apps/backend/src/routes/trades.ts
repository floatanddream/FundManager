import { success, failure, responseSchema } from '../response.js'
import type { FastifyPluginAsync } from 'fastify'
import {
    authenticateLedger,
    toTradeResponse,
    withDisplayFundName
} from '../ledger/http.js'
import {
    IdempotencyConflictError,
    InsufficientSharesError,
    type NewTrade
} from '../ledger/store.js'

interface TradeQuery {
    fundCode?: string;    //按基金代码筛选(非必填)
}

const tradeBodySchema = {
    type: 'object',
    additionalProperties: false,
    required: ['fundCode', 'fundName', 'type', 'date', 'shares', 'nav', 'fee'],
    properties: {
        fundCode: { type: 'string', minLength: 1, maxLength: 20, pattern: '^[0-9A-Za-z]+$' },
        fundName: { type: 'string', minLength: 1, maxLength: 120 },
        type: { type: 'string', enum: ['buy', 'sell'] },
        date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
        shares: { type: 'number', exclusiveMinimum: 0, maximum: 100000000 },
        nav: { type: 'number', exclusiveMinimum: 0, maximum: 100000 },
        fee: { type: 'number', minimum: 0, maximum: 1000000000 }
    }
} as const

/** 注册账本交易查询与录入 API。 */
const trades: FastifyPluginAsync = async (fastify) => {
    fastify.get<{ Querystring: TradeQuery }>('/api/trades', {
        preHandler: authenticateLedger,
        schema: {
            querystring: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    fundCode: { type: 'string', minLength: 1, maxLength: 20, pattern: '^[0-9A-Za-z]+$' }
                }
            }
        }
    }, async (request, reply) => {
        const store = fastify.ledgerStore
        const userId = request.ledgerUserId

        if (!store || !userId) {
            return reply.code(503).send(failure('LEDGER_NOT_CONFIGURED', '账本服务尚未配置'))
        }

        const userTrades = store.listTrades(userId)
        const filteredTrades = request.query.fundCode
            ? userTrades.filter((trade) => trade.fundCode === request.query.fundCode)
            : userTrades

        if (!filteredTrades.length) {
            return success([])
        }
        const { names } = await fastify.getFundCatalog()
        return success(filteredTrades.map((trade) => withDisplayFundName(toTradeResponse(trade), names)))
    })

    fastify.post<{ Body: NewTrade }>('/api/trades', {
        preHandler: authenticateLedger,
        schema: {
            body: tradeBodySchema,
            headers: {
                type: 'object',
                properties: {
                    'idempotency-key': { type: 'string', minLength: 1, maxLength: 128 }
                }
            },
            response: {
                201: responseSchema(tradeResponseSchema),
                200: responseSchema(tradeResponseSchema),
                400: messageResponseSchema,
                401: messageResponseSchema,
                409: messageResponseSchema,
                503: messageResponseSchema
            }
        }
    }, async (request, reply) => {
        const validationError = validateTradePrecision(request.body)

        if (validationError) {
            return reply.code(400).send(failure('INVALID_REQUEST', validationError))
        }

        const store = fastify.ledgerStore
        const userId = request.ledgerUserId

        if (!store || !userId) {
            return reply.code(503).send(failure('LEDGER_NOT_CONFIGURED', '账本服务尚未配置'))
        }

        try {
            const idempotencyHeader = request.headers['idempotency-key']
            const idempotencyKey = typeof idempotencyHeader === 'string' ? idempotencyHeader : undefined
            const result = store.createTrade(
                userId,
                request.body,
                idempotencyKey
            )
            const statusCode = result.duplicate ? 200 : 201
            return reply.code(statusCode).send(success(toTradeResponse(result.trade)))
        } catch (error) {
            if (error instanceof InsufficientSharesError) {
                return reply.code(409).send(failure('INSUFFICIENT_SHARES', error.message))
            }

            if (error instanceof IdempotencyConflictError) {
                return reply.code(409).send(failure('IDEMPOTENCY_CONFLICT', error.message))
            }

            throw error
        }
    })
}

const tradeResponseSchema = {
    type: 'object',
    required: ['id', 'fundCode', 'fundName', 'type', 'date', 'shares', 'nav', 'fee', 'cashAmount', 'createdAt'],
    properties: {
        id: { type: 'string' },
        fundCode: { type: 'string' },
        fundName: { type: 'string' },
        type: { type: 'string', enum: ['buy', 'sell'] },
        date: { type: 'string' },
        shares: { type: 'number' },
        nav: { type: 'number' },
        fee: { type: 'number' },
        cashAmount: { type: 'number' },
        createdAt: { type: 'string' }
    }
} as const

const messageResponseSchema = responseSchema({ type: 'null' })

// 校验交易小数精度和日期格式。
function validateTradePrecision(trade: NewTrade): string | null {
    if (!hasAtMostDecimals(trade.shares, 6)) {
        return '份额最多支持 6 位小数'
    }

    if (!hasAtMostDecimals(trade.nav, 8)) {
        return '净值最多支持 8 位小数'
    }

    if (!hasAtMostDecimals(trade.fee, 2)) {
        return '手续费最多支持 2 位小数'
    }

    const tradeDate = new Date(`${trade.date}T00:00:00.000Z`)

    if (Number.isNaN(tradeDate.getTime()) || tradeDate.toISOString().slice(0, 10) !== trade.date) {
        return '交易日期无效'
    }

    return null
}

// 判断数值的小数位数是否未超过指定精度。
function hasAtMostDecimals(value: number, maximumDecimals: number): boolean {
    const [mantissa = '', exponentText] = value.toString().toLowerCase().split('e')
    const decimalPlaces = mantissa.split('.')[1]?.length ?? 0
    const exponent = exponentText ? Number(exponentText) : 0

    return Math.max(0, decimalPlaces - exponent) <= maximumDecimals
}

export default trades
