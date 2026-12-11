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

export function getAssets(token: string, signal?: AbortSignal) {
    return requestJson<AssetSummary>('/api/assets', token, { signal })
}

export function getTrades(token: string, signal?: AbortSignal) {
    return requestJson<Trade[]>('/api/trades', token, { signal })
}

export function getPosition(token: string, fundCode: string, signal?: AbortSignal) {
    return requestJson<PositionDetail>(`/api/assets/${encodeURIComponent(fundCode)}`, token, { signal })
}

export function createTrade(token: string, trade: TradeInput, idempotencyKey: string) {
    return requestJson<Trade>('/api/trades', token, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(trade),
    }, false)
}
