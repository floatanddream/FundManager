import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { addAlertConnection, closeAlertConnections } from '../alerts/connections.js'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'

/**
 * 注册当前账本的实时预警事件流，停服前结束所有连接。
 *
 * @param fastify 当前服务实例
 * @returns 注册完成的 Promise
 */
export default async function alertStream(fastify: FastifyInstance): Promise<void> {
    fastify.get('/api/alerts/stream', { preHandler: authenticateLedger }, streamAlerts)
    fastify.addHook('preClose', async () => {
        if (fastify.ledgerStore) closeAlertConnections(fastify.ledgerStore)
    })
}

/**
 * 为已认证账本建立预警事件流。
 *
 * @param request 已绑定账本身份的请求
 * @param reply 未配置账本时返回错误，其余情况保持 HTTP 连接
 * @returns 完成事件流注册的 Promise
 * @remarks 消息已由后端保存，连接断开后客户端可查询历史补齐。
 */
async function streamAlerts(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId
    if (!store || !userId) {
        await ledgerNotConfigured(reply)
        return
    }
    reply.hijack()
    reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
    })
    const sessionId = request.account?.sessionId
    const auth = request.server.authStore!
    addAlertConnection(store, userId, reply.raw, {
        id: sessionId,
        isActive: () => sessionId ? auth.sessions.isActive(userId, sessionId) : !auth.isBound(userId)
    })
}
