import type { LedgerCredential } from '@/stores/session'
import type { AlertHistoryQuery, AlertHistoryResponse, AlertUnreadResponse } from '@fundmanager/contracts'
import { requestJson } from '@/api/client'

/** 查询当前账本的预警历史，按触发时间倒序返回。 */
export function getAlertHistory(credential: LedgerCredential, query: AlertHistoryQuery, signal: AbortSignal) {
    const params = new URLSearchParams()
    if (query.fundCode) params.set('fundCode', query.fundCode)
    if (query.unreadOnly) params.set('unreadOnly', 'true')
    if (query.page) params.set('page', String(query.page))
    if (query.pageSize) params.set('pageSize', String(query.pageSize))
    return requestJson<AlertHistoryResponse>('/api/alerts/history?' + params, credential, { signal })
}

/** 获取当前账本未读消息数量，不触发行情采集。 */
export function getAlertUnread(credential: LedgerCredential, signal: AbortSignal) {
    return requestJson<AlertUnreadResponse>('/api/alerts/unread-count', credential, { signal })
}

/** 将一条属于当前账本的消息标记已读，返回最新未读数。 */
export function readAlertNotification(credential: LedgerCredential, id: string) {
    return requestJson<AlertUnreadResponse>('/api/alerts/history/' + encodeURIComponent(id) + '/read', credential, { method: 'PATCH' })
}

/** 将当前账本所有消息标记已读，返回最新未读数。 */
export function readAllAlertNotifications(credential: LedgerCredential) {
    return requestJson<AlertUnreadResponse>('/api/alerts/history/read-all', credential, { method: 'PATCH' })
}
