import type { CreateTradeRequest, EditTradeRequest, TradeVersionRequest } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { authenticateLedger, ledgerNotConfigured, toTradeResponse } from '../ledger/http.js'
import { tradeBodySchema, tradeResponseSchema, validateTradePrecision } from '../ledger/trade-validation.js'
import {
    DividendPurchaseNotFoundError, InsufficientSharesError, TradeConflictError, TradeNotFoundError
} from '../ledger/store.js'
import { failure, responseSchema, success } from '../response.js'

interface TradeParams {
    id: string;    //待修正或查询的交易编号(必填)
}

const params = { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } }
const version = { type: 'integer', minimum: 0 }
const response = { 200: responseSchema(tradeResponseSchema) }

/** 修正入口与普通交易录入共用字段精度、序列化和账本认证。 */
const revisions: FastifyPluginAsync = async (fastify) => {
    fastify.addHook('preHandler', authenticateLedger)
    fastify.patch<{ Params: TradeParams; Body: EditTradeRequest }>('/api/trades/:id', {
        schema: {
            params, response,
            body: {
                type: 'object', required: ['version'], minProperties: 2, additionalProperties: false,
                properties: { ...tradeBodySchema.properties, version }
            }
        }
    }, editTrade)
    fastify.post<{ Params: TradeParams; Body: TradeVersionRequest }>('/api/trades/:id/void', {
        schema: {
            params, response,
            body: { type: 'object', required: ['version'], additionalProperties: false, properties: { version } }
        }
    }, voidTrade)
    fastify.get<{ Params: TradeParams }>('/api/trades/:id/revisions', {
        schema: {
            params,
            response: {
                200: responseSchema({
                    type: 'array',
                    items: {
                        type: 'object',
                        properties: {
                            action: { type: 'string' }, createdAt: { type: 'string' },
                            before: tradeResponseSchema, after: tradeResponseSchema
                        }
                    }
                })
            }
        }
    }, listRevisions)
}

/**
 * 修正交易日期或成交数据，并按新内容复核后续持仓。
 *
 * @param request 当前账本中的交易编号、读取版本和待修改字段
 * @param reply 设置校验失败或版本冲突的响应状态
 * @returns 修正后的交易及新版本号
 * @remarks 不允许更换基金或交易类型。历史快照与修改在同一事务中写入。
 */
async function editTrade(request: FastifyRequest<{ Params: TradeParams; Body: EditTradeRequest }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId
    if (!store || !userId) return reply.code(503).send(ledgerNotConfigured())
    const { id } = request.params
    const current = store.getTrade(userId, id)
    if (!current) return reply.code(404).send(failure('TRADE_NOT_FOUND', '账本中没有这笔交易'))
    const { version, ...patch } = request.body
    if ((patch.type && patch.type !== current.type) || (patch.fundCode && patch.fundCode !== current.fundCode)) {
        return reply.code(400).send(failure('INVALID_REQUEST', '更换基金或交易类型时，请作废原记录后重新录入'))
    }
    const { fundCode, fundName, type, date, shares, nav, fee, dividendAmount } = current
    const input = { fundCode, fundName, type, date, shares, nav, fee, dividendAmount, ...patch } as CreateTradeRequest
    const error = validateTradePrecision(input)
    if (error) return reply.code(400).send(failure('INVALID_REQUEST', error))
    try {
        const result = store.reviseTrade(userId, id, version, input)
        const msg = result.version === version ? '交易内容没有变化，已保留原记录' : `已修正基金 ${result.fundCode} 的交易记录`
        return success(toTradeResponse(result), msg)
    } catch (error) {
        return revisionError(error, reply)
    }
}

/**
 * 作废误录交易，使其不再影响持仓和收益。
 *
 * @param request 目标交易编号和用户查看时的版本
 * @param reply 设置记录不存在或持仓冲突的响应状态
 * @returns 标记为已作废的交易
 * @remarks 只处理认证账本中的交易，保留原交易、关联申请和历史快照。
 */
async function voidTrade(request: FastifyRequest<{ Params: TradeParams; Body: TradeVersionRequest }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return reply.code(503).send(ledgerNotConfigured())
    try {
        const result = store.reviseTrade(request.ledgerUserId, request.params.id, request.body.version, null)
        return success(toTradeResponse(result), `已作废基金 ${result.fundCode} 的交易记录`)
    } catch (error) {
        return revisionError(error, reply)
    }
}

/**
 * 查看一笔交易历次编辑和作废前后的完整快照。
 *
 * @param request 交易编号及认证后的账本用户
 * @param reply 设置记录不存在时的响应状态
 * @returns 操作时间、操作类型和交易快照列表
 * @remarks 只允许查询当前账本，未修改的交易返回空数组。
 */
async function listRevisions(request: FastifyRequest<{ Params: TradeParams }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return reply.code(503).send(ledgerNotConfigured())
    try {
        const data = store.listTradeRevisions(request.ledgerUserId, request.params.id)
        return success(data, `已查询交易修改历史，共 ${data.length} 条`)
    } catch (error) {
        return revisionError(error, reply)
    }
}

// 不向其他账本透露交易是否存在。
function revisionError(error: unknown, reply: FastifyReply) {
    if (error instanceof TradeNotFoundError) return reply.code(404).send(failure('TRADE_NOT_FOUND', error.message))
    if (error instanceof TradeConflictError || error instanceof InsufficientSharesError || error instanceof DividendPurchaseNotFoundError) {
        return reply.code(409).send(failure('TRADE_CONFLICT', error.message))
    }
    throw error
}

export default revisions
