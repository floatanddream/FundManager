import { requestJson } from '@/api/client'
import type { TradeInput } from '@/lib/trade-form'

export type Trade = TradeInput & {
    id: string
    cashAmount: number

    displayFundName?: string;    //基金目录名称(非必填)
}

export type Position = {
    fundCode: string
    fundName: string

    displayFundName?: string;    //基金目录名称(非必填)

    shares: number
    cost: number
    nav: number
    navDate: string
    value: number
    holdingProfit: number
    realizedProfit: number
    navSource: 'confirmed' | 'trade'
}

export type AssetSummary = {
    positions: Position[]
    totalValue: number
    totalCost: number
    holdingProfit: number
    realizedProfit: number
}

export type PositionDetail = {
    position: Position
    trades: Trade[]
}

/** 返回当前账本资产汇总，包含持有基金和已实现盈亏。 */
export function getAssets(token: string, signal?: AbortSignal) {
    return requestJson<AssetSummary>('/api/assets', token, { signal })
}

/** 获取当前账本的已确认交易，顺序沿用服务端返回结果。 */
export function getTrades(token: string, signal?: AbortSignal) {
    return requestJson<Trade[]>('/api/trades', token, { signal })
}

/** 获取单只基金的账本持仓及关联交易，基金代码作为路径参数编码。 */
export function getPosition(token: string, fundCode: string, signal?: AbortSignal) {
    return requestJson<PositionDetail>(`/api/assets/${encodeURIComponent(fundCode)}`, token, { signal })
}

/** 提交已确认交易。原样重试时调用方须沿用同一个幂等键。 */
export function createTrade(token: string, trade: TradeInput, idempotencyKey: string) {
    return requestJson<Trade>('/api/trades', token, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(trade),
    }, false)
}
