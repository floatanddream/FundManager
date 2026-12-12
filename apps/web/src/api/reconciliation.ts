import type {
    EditTradeRequest, ReconciliationRow, TradeResponse, TradeRevision, TradeVersionRequest,
} from '@fundmanager/contracts'
import { requestJson } from '@/api/client'

/** 读取有效交易及逐笔余额，平台对账值只保留在本地表单。 */
export function getReconciliation(token: string, fundCode: string, signal?: AbortSignal) {
    return requestJson<ReconciliationRow[]>(`/api/assets/${encodeURIComponent(fundCode)}/reconciliation`, token, { signal })
}

/** 按交易编号读取历史快照，包含已作废交易。 */
export function getTradeRevisions(token: string, id: string, signal?: AbortSignal) {
    return requestJson<TradeRevision[]>(`/api/trades/${encodeURIComponent(id)}/revisions`, token, { signal })
}

/** 提交当前版本和修正字段，写入失败时不自动重试。 */
export function editTrade(token: string, id: string, input: EditTradeRequest) {
    return requestJson<TradeResponse>(`/api/trades/${encodeURIComponent(id)}`, token, {
        method: 'PATCH', body: JSON.stringify(input),
    }, false)
}

/** 仅作废指定版本，保留原始流水和修正历史。 */
export function voidTrade(token: string, id: string, input: TradeVersionRequest) {
    return requestJson<TradeResponse>(`/api/trades/${encodeURIComponent(id)}/void`, token, {
        method: 'POST', body: JSON.stringify(input),
    }, false)
}
