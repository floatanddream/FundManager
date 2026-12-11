import type { AssetSummaryResponse, CreateTradeRequest, PositionDetailResponse, TradeListItem, TradeResponse } from '@fundmanager/contracts'
import { requestJson } from '@/api/client'

/** 返回当前账本资产汇总，包含持有基金和已实现盈亏。 */
export function getAssets(token: string, signal?: AbortSignal) {
    return requestJson<AssetSummaryResponse>('/api/assets', token, { signal })
}

/** 获取当前账本的已确认交易，顺序沿用服务端返回结果。 */
export function getTrades(token: string, signal?: AbortSignal) {
    return requestJson<TradeListItem[]>('/api/trades', token, { signal })
}

/** 获取单只基金的账本持仓及关联交易，基金代码作为路径参数编码。 */
export function getPosition(token: string, fundCode: string, signal?: AbortSignal) {
    return requestJson<PositionDetailResponse>(`/api/assets/${encodeURIComponent(fundCode)}`, token, { signal })
}

/** 提交已确认交易。原样重试时调用方须沿用同一个幂等键。 */
export function createTrade(token: string, trade: CreateTradeRequest, idempotencyKey: string) {
    return requestJson<TradeResponse>('/api/trades', token, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(trade),
    }, false)
}
