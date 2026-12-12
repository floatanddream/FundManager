import type { ConfirmTradeOrderRequest, CreateTradeOrderRequest } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { hasAtMostDecimals } from '../ledger/precision.js'
import {
    IdempotencyConflictError,
    InsufficientSharesError,
    TradeOrderConflictError,
    TradeOrderNotFoundError
} from '../ledger/store.js'
import { failure, responseSchema, success } from '../response.js'

interface OrderParams {
    id: string;    //当前账本的申请编号(必填)
}

interface OrderQuery {
    fundCode?: string;    //筛选基金代码(非必填)
}

const date = { type: 'string', format: 'date' }
const fundCode = { type: 'string', pattern: '^[0-9A-Za-z]{1,20}$' }
const shares = { type: 'number', exclusiveMinimum: 0, maximum: 100000000 }
const params = { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } }
const fields = {
    type: { type: 'string', enum: ['buy', 'sell'] },
    fundCode,
    fundName: { type: 'string', minLength: 1, maxLength: 120 },
    date,
    expectedDate: date,
    shares,
    amount: { type: 'number', exclusiveMinimum: 0, maximum: 1000000000 }
}
const orderSchema = {
    type: 'object',
    required: ['id', 'status', 'fundCode', 'fundName', 'type', 'date'],
    properties: {
        ...fields,
        id: { type: 'string' },
        status: { type: 'string' },
        tradeId: { type: 'string' },
        tradeVoided: { type: 'boolean' },
        cashAmount: { type: 'number' }
    }
}
const response = { 200: responseSchema(orderSchema) }

/** 交易申请与已确认交易分开查询，只有手动确认才写入交易流水。 */
const tradeOrders: FastifyPluginAsync = async (fastify) => {
    fastify.addHook('preHandler', authenticateLedger)
    const url = '/api/trade-orders'
    fastify.get<{ Querystring: OrderQuery }>(url, {
        schema: {
            querystring: { type: 'object', properties: { fundCode } },
            response: { 200: responseSchema({ type: 'array', items: orderSchema }) }
        }
    }, listOrders)

    fastify.post<{ Body: CreateTradeOrderRequest }>(url, {
        schema: {
            headers: { type: 'object', properties: { 'idempotency-key': { type: 'string', minLength: 1, maxLength: 128 } } },
            body: {
                type: 'object',
                additionalProperties: false,
                required: ['type', 'fundCode', 'fundName', 'date'],
                properties: fields,
                if: { properties: { type: { const: 'buy' } } },
                then: { required: ['amount'], not: { required: ['shares'] } },
                else: { required: ['shares'], not: { required: ['amount'] } }
            },
            response: { ...response, 201: responseSchema(orderSchema) }
        }
    }, createOrder)

    fastify.post<{ Params: OrderParams; Body: ConfirmTradeOrderRequest }>(url + '/:id/confirm', {
        schema: {
            params, response,
            body: {
                type: 'object',
                additionalProperties: false,
                required: ['date', 'nav', 'fee'],
                properties: {
                    date, shares,
                    nav: { type: 'number', exclusiveMinimum: 0, maximum: 100000 },
                    fee: { type: 'number', minimum: 0, maximum: 1000000000 }
                }
            }
        }
    }, confirmOrder)

    fastify.post<{ Params: OrderParams }>(url + '/:id/cancel', { schema: { params, response } }, cancelOrder)
    fastify.post<{ Params: OrderParams }>(url + '/:id/settle', { schema: { params, response } }, settleOrder)
}

/**
 * 查询交易申请，包含待处理和已结束的记录。
 *
 * @param request 可按基金代码筛选
 * @param reply 用于返回账本配置异常
 * @returns 按申请时间倒序排列的记录
 * @remarks 仅查询认证用户的账本。
 */
async function listOrders(request: FastifyRequest<{ Querystring: OrderQuery }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return reply.code(503).send(ledgerNotConfigured())
    const orders = store.listTradeOrders(request.ledgerUserId, request.query.fundCode)
    return success(orders, `已查询交易申请，共 ${orders.length} 笔`)
}

/**
 * 记录申购金额或预留赎回份额，预计确认日期可留空。
 *
 * @param request 包含申请信息和可选的幂等键
 * @param reply 设置创建、重试或冲突状态码
 * @returns 新建或已存在的交易申请
 * @remarks 相同账本使用相同幂等键重试时不会再次冻结份额。
 */
async function createOrder(request: FastifyRequest<{ Body: CreateTradeOrderRequest }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return reply.code(503).send(ledgerNotConfigured())
    const input = request.body
    if (input.expectedDate && input.expectedDate < input.date) {
        return reply.code(400).send(failure('INVALID_REQUEST', '预计确认日期不能早于申请日期'))
    }
    if (input.type === 'buy' && !hasAtMostDecimals(input.amount, 2)) {
        return reply.code(400).send(failure('INVALID_REQUEST', '申购金额最多支持 2 位小数'))
    }
    if (input.type === 'sell' && !hasAtMostDecimals(input.shares, 6)) {
        return reply.code(400).send(failure('INVALID_REQUEST', '赎回份额最多支持 6 位小数'))
    }
    try {
        const key = request.headers['idempotency-key']
        const { order, duplicate } = store.createTradeOrder(request.ledgerUserId, input, typeof key === 'string' ? key : undefined)
        const name = input.type === 'buy' ? '申购' : '赎回'
        const msg = duplicate ? `已返回原${name}申请` : `已记录基金 ${input.fundCode} 的${name}申请`
        return reply.code(duplicate ? 200 : 201).send(success(order, msg))
    } catch (error) {
        return orderError(error, reply)
    }
}

/**
 * 根据用户录入的确认单将申请转为已确认交易。
 *
 * @param request 申请编号、实际确认日期、净值、手续费及申购确认份额
 * @param reply 用于返回校验失败或申请冲突
 * @returns 已关联交易的申请，赎回进入待到账状态
 * @remarks 仅处理当前账本的申请，重试不重复入账。
 */
async function confirmOrder(request: FastifyRequest<{ Params: OrderParams; Body: ConfirmTradeOrderRequest }>, reply: FastifyReply) {
    const { shares, nav, fee } = request.body
    if ((shares !== undefined && !hasAtMostDecimals(shares, 6)) || !hasAtMostDecimals(nav, 8) || !hasAtMostDecimals(fee, 2)) {
        return reply.code(400).send(failure('INVALID_REQUEST', '确认份额、净值和手续费最多分别保留 6、8、2 位小数'))
    }
    return changeOrder(request, reply, 'confirm', request.body)
}

/**
 * 撤销未确认的申请并释放对应的赎回份额。
 *
 * @param request 待撤销的申请编号
 * @param reply 用于返回状态冲突
 * @returns 撤销后的申请
 * @remarks 仅修改当前账本的申请，不影响已确认交易。
 */
async function cancelOrder(request: FastifyRequest<{ Params: OrderParams }>, reply: FastifyReply) {
    return changeOrder(request, reply, 'cancel')
}

/**
 * 记录已确认赎回款到账。
 *
 * @param request 已确认的赎回申请编号
 * @param reply 用于返回状态冲突
 * @returns 已到账的赎回申请
 * @remarks 只更新当前账本的申请状态，不再结转成本。
 */
async function settleOrder(request: FastifyRequest<{ Params: OrderParams }>, reply: FastifyReply) {
    return changeOrder(request, reply, 'settle')
}

// 三种操作共用账本身份和状态冲突处理。
function changeOrder(
    request: FastifyRequest<{ Params: OrderParams }>,
    reply: FastifyReply,
    action: 'confirm' | 'cancel' | 'settle',
    input?: ConfirmTradeOrderRequest
) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return reply.code(503).send(ledgerNotConfigured())
    try {
        const order = store.updateTradeOrder(request.ledgerUserId, request.params.id, action, input)
        const msg = { confirm: '交易已确认入账', cancel: '交易申请已撤销', settle: '赎回款已标记到账' }
        return success(order, msg[action])
    } catch (error) {
        return orderError(error, reply)
    }
}

// 未知异常交给应用统一记录。
function orderError(error: unknown, reply: FastifyReply) {
    if (error instanceof TradeOrderNotFoundError) return reply.code(404).send(failure('ORDER_NOT_FOUND', error.message))
    if (error instanceof TradeOrderConflictError) return reply.code(409).send(failure('ORDER_CONFLICT', error.message))
    if (error instanceof InsufficientSharesError) return reply.code(409).send(failure('INSUFFICIENT_SHARES', error.message))
    if (error instanceof IdempotencyConflictError) return reply.code(409).send(failure('IDEMPOTENCY_CONFLICT', error.message))
    throw error
}

export default tradeOrders
