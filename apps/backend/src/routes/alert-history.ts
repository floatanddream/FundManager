import type { AlertHistoryQuery } from '@fundmanager/contracts'
import { publishAlert } from '../alerts/connections.js'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { responseSchema, sendFailure, success } from '../response.js'

const text = { type: 'string' }
const number = { type: 'number' }
const nullableNumber = { type: 'number', nullable: true }
const nullableText = { type: 'string', nullable: true }
const notificationSchema = {
    type: 'object',
    required: [
        'id', 'ruleId', 'fundCode', 'fundName', 'condition', 'frequency', 'threshold', 'actualValue',
        'baselineValue', 'source', 'marketTime', 'triggeredAt', 'readAt', 'snapshot'
    ],
    properties: {
        id: text, ruleId: text, fundCode: text, fundName: text, condition: text, frequency: text,
        threshold: number, actualValue: number, baselineValue: nullableNumber, source: text,
        marketTime: text, triggeredAt: text, readAt: nullableText,
        snapshot: {
            type: 'object', required: ['nav', 'baselineAt', 'shares', 'cost', 'value'],
            properties: { nav: number, baselineAt: nullableText, shares: nullableNumber, cost: nullableNumber, value: nullableNumber }
        }
    }
}
const historySchema = {
    type: 'object', required: ['items', 'total', 'page', 'pageSize'],
    properties: {
        items: { type: 'array', items: notificationSchema },
        total: { type: 'integer' }, page: { type: 'integer' }, pageSize: { type: 'integer' }
    }
}
const unreadSchema = {
    type: 'object', required: ['unreadCount'], properties: { unreadCount: { type: 'integer' } }
}

/** 注册当前账本的预警消息查询与已读接口。 */
const alertHistory: FastifyPluginAsync = async (fastify) => {
    fastify.get<{ Querystring: AlertHistoryQuery }>('/api/alerts/history', {
        preHandler: authenticateLedger,
        schema: {
            querystring: {
                type: 'object', additionalProperties: false,
                properties: {
                    fundCode: { type: 'string', pattern: '^[0-9]{6}$' },
                    unreadOnly: { type: 'boolean' },
                    page: { type: 'integer', minimum: 1 },
                    pageSize: { type: 'integer', minimum: 1, maximum: 100 }
                }
            },
            response: { 200: responseSchema(historySchema) }
        }
    }, listAlertHistory)

    fastify.get('/api/alerts/unread-count', {
        preHandler: authenticateLedger,
        schema: { response: { 200: responseSchema(unreadSchema) } }
    }, readAlertUnreadCount)

    fastify.patch('/api/alerts/history/read-all', {
        preHandler: authenticateLedger,
        schema: { response: { 200: responseSchema(unreadSchema) } }
    }, markAllAlertsRead)

    fastify.patch<{ Params: { id: string } }>('/api/alerts/history/:id/read', {
        preHandler: authenticateLedger,
        schema: {
            params: { type: 'object', required: ['id'], properties: { id: { type: 'string', minLength: 1 } } },
            response: { 200: responseSchema(unreadSchema) }
        }
    }, markAlertRead)
}

/**
 * 分页查询当前账本保存的预警消息。
 *
 * @param request 已认证账本及基金、未读和分页筛选
 * @param reply 未配置账本时返回错误
 * @returns 按触发时间倒序排列的消息与匹配总数
 */
async function listAlertHistory(request: FastifyRequest<{ Querystring: AlertHistoryQuery }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId
    if (!store || !userId) return ledgerNotConfigured(reply)
    const history = store.notifications.list(userId, request.query)
    return success(history, `已查询当前账本的 ${history.total} 条预警消息`)
}

/**
 * 查询当前账本尚未读取的预警数量。
 *
 * @param request 已认证的账本身份
 * @param reply 未配置账本时返回错误
 * @returns 当前账本的未读数量
 */
async function readAlertUnreadCount(request: FastifyRequest, reply: FastifyReply) {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId
    if (!store || !userId) return ledgerNotConfigured(reply)
    return success({ unreadCount: store.notifications.unreadCount(userId) }, '已查询当前账本的未读预警数量')
}

/**
 * 将当前账本的一条预警标记为已读。
 *
 * @param request 已认证账本及消息编号
 * @param reply 消息不属于当前账本时返回 404
 * @returns 标记后的未读数量
 * @remarks 重复操作保留首次已读时间。
 */
async function markAlertRead(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId
    if (!store || !userId) return ledgerNotConfigured(reply)
    const id = request.params.id
    const status = store.notifications.markRead(userId, id, new Date().toISOString())
    if (status === 'missing') {
        return sendFailure(reply, 404, 'ALERT_MESSAGE_NOT_FOUND', '当前账本中没有该预警消息')
    }
    const unreadCount = store.notifications.unreadCount(userId)
    if (status === 'updated') publishAlert(store, userId, { type: 'read', data: { id, unreadCount } })
    return success({ unreadCount }, '已将预警消息标记为已读')
}

/**
 * 将当前账本的全部未读预警标记为已读。
 *
 * @param request 已认证的账本身份
 * @param reply 未配置账本时返回错误
 * @returns 操作后的未读数量
 */
async function markAllAlertsRead(request: FastifyRequest, reply: FastifyReply) {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId
    if (!store || !userId) return ledgerNotConfigured(reply)
    const changed = store.notifications.markAllRead(userId, new Date().toISOString())
    const unreadCount = store.notifications.unreadCount(userId)
    if (changed) publishAlert(store, userId, { type: 'read', data: { id: null, unreadCount } })
    return success({ unreadCount }, '已将当前账本的预警消息全部标记为已读')
}

export default alertHistory
