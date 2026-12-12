import { tradeBodySchema, tradeResponseSchema, validateTradePrecision } from '../ledger/trade-validation.js'
import type { CreateTradeRequest, TradeListItem } from '@fundmanager/contracts'
import { success, failure, responseSchema } from '../response.js'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import {
    authenticateLedger,
    ledgerNotConfigured,
    toTradeResponse,
    withDisplayFundName
} from '../ledger/http.js'
import {
    DividendPurchaseNotFoundError,
    IdempotencyConflictError,
    InsufficientSharesError
} from '../ledger/store.js'

interface TradeQuery {
    fundCode?: string;    //按基金代码筛选(非必填)
}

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
    }, listTrades)

    fastify.post<{ Body: CreateTradeRequest }>('/api/trades', {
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
    }, createTrade)
}

/**
 * 查询当前账本的交易记录。
 *
 * @remarks 提供基金代码时，只返回该基金的交易。基金目录名称单独返回，保留交易录入名称。
 * @param request 提供认证后的账本用户和可选的基金代码
 * @param reply 用于设置当前 HTTP 响应的状态码
 * @returns 交易记录列表，查无对应交易时返回空数组
 */
async function listTrades(request: FastifyRequest<{ Querystring: TradeQuery }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId

    if (!store || !userId) {
        return reply.code(503).send(ledgerNotConfigured())
    }

    const userTrades = store.listTrades(userId)
    const { fundCode } = request.query
    const filteredTrades = fundCode
        ? userTrades.filter((trade) => trade.fundCode === fundCode)
        : userTrades

    if (!filteredTrades.length) {
        const msg = fundCode ? `账本暂无基金 ${fundCode} 的交易记录` : '账本暂无交易记录'
        return success<TradeListItem[]>([], msg)
    }
    const { names } = await request.server.getFundCatalog()
    const subject = fundCode ? `基金 ${fundCode} 的交易记录` : '账本交易记录'
    const data: TradeListItem[] = filteredTrades.map((trade) => withDisplayFundName(toTradeResponse(trade), names))
    return success(data, `已查询${subject}，共 ${filteredTrades.length} 笔`)
}

/**
 * 记录一笔已确认的申购、赎回或分红。
 *
 * @remarks 录入前校验日期、类型字段和数值精度。重复提交相同幂等键和交易内容时返回原记录。
 * @param request 包含交易内容、可选的幂等键及认证后的账本用户
 * @param reply 用于设置当前 HTTP 响应的状态码
 * @returns 新增时返回 201，幂等重试返回 200，交易冲突时返回 409
 */
async function createTrade(request: FastifyRequest<{ Body: CreateTradeRequest }>, reply: FastifyReply) {
    const validationError = validateTradePrecision(request.body)
    if (validationError) {
        return reply.code(400).send(failure('INVALID_REQUEST', validationError))
    }

    const store = request.server.ledgerStore
    const userId = request.ledgerUserId
    if (!store || !userId) {
        return reply.code(503).send(ledgerNotConfigured())
    }

    try {
        const idempotencyHeader = request.headers['idempotency-key']
        const idempotencyKey = typeof idempotencyHeader === 'string' ? idempotencyHeader : undefined
        const { trade, duplicate } = store.createTrade(userId, request.body, idempotencyKey)
        const statusCode = duplicate ? 200 : 201
        const subject = `基金 ${trade.fundCode} 的${tradeTypeName(trade.type)}`
        const msg = duplicate ? `${subject}已入账，已返回原记录` : `已记录${subject}`
        return reply.code(statusCode).send(success(toTradeResponse(trade), msg))
    } catch (error) {
        if (error instanceof InsufficientSharesError) {
            return reply.code(409).send(failure('INSUFFICIENT_SHARES', error.message))
        }
        if (error instanceof DividendPurchaseNotFoundError) {
            return reply.code(409).send(failure('DIVIDEND_PURCHASE_NOT_FOUND', error.message))
        }
        if (error instanceof IdempotencyConflictError) {
            return reply.code(409).send(failure('IDEMPOTENCY_CONFLICT', error.message))
        }
        throw error
    }
}

const messageResponseSchema = responseSchema({ type: 'null' })

// 返回接口响应和日志中使用的交易类型名称。
function tradeTypeName(type: CreateTradeRequest['type']): string {
    switch (type) {
        case 'buy': return '申购交易'
        case 'sell': return '赎回交易'
        case 'cash_dividend': return '现金分红记录'
        case 'dividend_reinvestment': return '红利再投记录'
    }
}

export default trades
