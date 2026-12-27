import type { ServerResponse } from 'node:http'
import type { AlertStreamEvent } from '@fundmanager/contracts'
import type { LedgerStore } from '../ledger/store.js'

const heartbeatInterval = 20_000
const maxPendingBytes = 64 * 1024

interface AlertConnections {
    users: Map<string, Set<ServerResponse>>;    //按用户分组的在线连接(必填)

    heartbeat: ReturnType<typeof setInterval>;    //当前账本的共享心跳(必填)
}

const connections = new WeakMap<LedgerStore, AlertConnections>()

// 慢连接超过缓冲限制时立即关闭，客户端重连后查询已保存的消息。
function writeEvent(response: ServerResponse, text: string): boolean {
    if (response.destroyed || response.writableEnded || response.writableLength > maxPendingBytes) {
        response.destroy()
        return false
    }
    try {
        if (response.write(text)) return true
    } catch {
        // 连接可能在发送前已断开。
    }
    response.destroy()
    return false
}

// SSE 的 data 必须为单行 JSON，消息编号使用服务端生成的 UUID。
function formatEvent(event: AlertStreamEvent): string {
    const id = event.type === 'notification' ? `id: ${event.data.id}\n` : ''
    return `${id}event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`
}

// 删除连接后，空账本和空连接组立即释放。
function removeConnection(store: LedgerStore, userId: string, response: ServerResponse): void {
    const group = connections.get(store)
    const user = group?.users.get(userId)
    if (!group || !user) return
    user.delete(response)
    if (user.size === 0) group.users.delete(userId)
    if (group.users.size === 0) {
        clearInterval(group.heartbeat)
        connections.delete(store)
    }
}

/**
 * 注册已认证的连接并立即发送当前未读数量，断开时释放资源。
 *
 * @param store 当前账本存储
 * @param userId 已认证的用户编号
 * @param response 保持打开的 HTTP 响应
 * @returns 无返回值
 */
export function addAlertConnection(store: LedgerStore, userId: string, response: ServerResponse): void {
    let group = connections.get(store)
    if (!group) {
        const users = new Map<string, Set<ServerResponse>>()
        const heartbeat = setInterval(() => {
            for (const [id, clients] of users) {
                for (const client of clients) {
                    if (!writeEvent(client, ': heartbeat\n\n')) removeConnection(store, id, client)
                }
            }
        }, heartbeatInterval)
        heartbeat.unref()
        group = { users, heartbeat }
        connections.set(store, group)
    }
    let clients = group.users.get(userId)
    if (!clients) {
        clients = new Set()
        group.users.set(userId, clients)
    }
    clients.add(response)
    response.once('close', () => removeConnection(store, userId, response))
    response.once('error', () => {
        removeConnection(store, userId, response)
        response.destroy()
    })
    const ready: AlertStreamEvent = { type: 'ready', data: { unreadCount: store.notifications.unreadCount(userId) } }
    if (!writeEvent(response, formatEvent(ready))) removeConnection(store, userId, response)
}

/**
 * 向同一账本的在线连接发送已提交事件，发送失败由站内记录补查。
 *
 * @param store 当前账本存储
 * @param userId 接收事件的用户编号
 * @param event 已提交的预警事件
 * @returns 无返回值
 */
export function publishAlert(store: LedgerStore, userId: string, event: AlertStreamEvent): void {
    const clients = connections.get(store)?.users.get(userId)
    if (!clients) return
    const text = formatEvent(event)
    for (const client of clients) {
        if (!writeEvent(client, text)) removeConnection(store, userId, client)
    }
}

/**
 * 服务关闭前结束当前账本的全部事件流，释放心跳。
 *
 * @param store 当前账本存储
 * @returns 无返回值
 */
export function closeAlertConnections(store: LedgerStore): void {
    const group = connections.get(store)
    if (!group) return
    connections.delete(store)
    clearInterval(group.heartbeat)
    for (const clients of group.users.values()) {
        for (const client of clients) client.end()
    }
    group.users.clear()
}
