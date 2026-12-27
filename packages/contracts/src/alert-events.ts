import type { AlertNotification } from './alert-notifications.js'

/** type 对应 SSE event 字段，data 是 JSON 数据。心跳注释不产生业务事件。 */
export type AlertStreamEvent =
    | { type: 'ready'; data: { unreadCount: number } }
    | { type: 'notification'; data: AlertNotification }
    | { type: 'read'; data: { id: string | null; unreadCount: number } }
