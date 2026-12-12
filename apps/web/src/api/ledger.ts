import type {
    AssetSummaryResponse,
    AssetIndustriesResponse,
    AllocationResponse,
    IndustryView,
    ConfirmTradeOrderRequest,
    CreateTradeOrderRequest,
    CreateTradeRequest,
    FundPerformanceQuery,
    FundPerformanceResponse,
    IntradayHistoryResponse,
    PositionDetailResponse,
    ProfitHistoryQuery,
    ProfitHistoryResponse,
    ProfitTrendQuery,
    ProfitTrendResponse,
    TradeListItem,
    TradeOrderResponse,
    TradeResponse
} from '@fundmanager/contracts'
import { requestJson } from '@/api/client'

/** 返回当前账本资产汇总，包含持有基金和已实现盈亏。 */
export function getAssets(token: string, signal?: AbortSignal) {
    return requestJson<AssetSummaryResponse>('/api/assets', token, { signal })
}

/** 查询当前持仓按基金披露行业配置折算的组合行业分布。 */
export function getAssetIndustries(token: string, view: IndustryView, signal?: AbortSignal) {
    return requestJson<AssetIndustriesResponse>('/api/assets/industries?view=' + view, token, { signal })
}

/** 获取当前账本的已确认交易，顺序沿用服务端返回结果。 */
export function getTrades(token: string, signal?: AbortSignal) {
    return requestJson<TradeListItem[]>('/api/trades', token, { signal })
}

/** 获取单只基金的账本持仓及关联交易，基金代码作为路径参数编码。 */
export function getPosition(token: string, fundCode: string, signal?: AbortSignal) {
    return requestJson<PositionDetailResponse>(`/api/assets/${encodeURIComponent(fundCode)}`, token, { signal })
}

/** 查询基金的逐日收益明细，可按净值日期范围缩小结果。 */
export function getProfitHistory(
    token: string,
    fundCode: string,
    range?: ProfitHistoryQuery,
    signal?: AbortSignal
) {
    const query = new URLSearchParams()
    if (range?.startDate) query.set('startDate', range.startDate)
    if (range?.endDate) query.set('endDate', range.endDate)
    const search = query.toString()
    const suffix = search ? `?${search}` : ''
    return requestJson<ProfitHistoryResponse>(
        `/api/assets/${encodeURIComponent(fundCode)}/history${suffix}`,
        token,
        { signal }
    )
}

/** 查询基金盈亏走势，按区间和数据粒度返回图表点。 */
export function getProfitTrend(
    token: string,
    fundCode: string,
    query: ProfitTrendQuery,
    signal?: AbortSignal
) {
    const params = trendParams(query)
    return requestJson<ProfitTrendResponse>(
        `/api/assets/${encodeURIComponent(fundCode)}/trend?${params.toString()}`,
        token,
        { signal }
    )
}

// 切换回预设区间后不再发送之前选择的日期。
function trendParams(query: ProfitTrendQuery | FundPerformanceQuery) {
    const params = new URLSearchParams({ period: query.period, interval: query.interval })
    if (query.period === 'custom' && query.startDate && query.endDate) {
        params.set('startDate', query.startDate)
        params.set('endDate', query.endDate)
    }
    return params
}

/** 查询基金公开净值，不受当前账本建仓日期限制。 */
export function getFundPerformance(token: string, fundCode: string, query: FundPerformanceQuery, signal?: AbortSignal) {
    return requestJson<FundPerformanceResponse>(
        `/api/funds/${encodeURIComponent(fundCode)}/performance?${trendParams(query)}`, token, { signal },
    )
}

/** 日期留空时由后端按北京时间选择交易日。 */
export function getIntradayHistory(token: string, fundCode: string, date?: string, signal?: AbortSignal) {
    const suffix = date ? '?' + new URLSearchParams({ date }) : ''
    return requestJson<IntradayHistoryResponse>(
        `/api/assets/${encodeURIComponent(fundCode)}/intraday${suffix}`, token, { signal },
    )
}

/** 提交已确认交易。原样重试时调用方须沿用同一个幂等键。 */
export function createTrade(token: string, trade: CreateTradeRequest, idempotencyKey: string) {
    return requestJson<TradeResponse>('/api/trades', token, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(trade),
    }, false)
}

/** 返回当前账本中的待确认交易和历史申请。 */
export function getTradeOrders(token: string, signal?: AbortSignal) {
    return requestJson<TradeOrderResponse[]>('/api/trade-orders', token, { signal })
}

/** 提交申购或赎回申请，网络重试时由幂等键避免重复创建。 */
export function createTradeOrder(token: string, order: CreateTradeOrderRequest, idempotencyKey: string) {
    return requestJson<TradeOrderResponse>('/api/trade-orders', token, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(order),
    }, false)
}

/** 根据销售平台确认单录入实际成交信息。 */
export function confirmTradeOrder(token: string, id: string, confirmation: ConfirmTradeOrderRequest) {
    return requestJson<TradeOrderResponse>(`/api/trade-orders/${encodeURIComponent(id)}/confirm`, token, {
        method: 'POST',
        body: JSON.stringify(confirmation),
    }, false)
}

/** 撤销仍待确认的申购或赎回申请。 */
export function cancelTradeOrder(token: string, id: string) {
    return requestJson<TradeOrderResponse>(`/api/trade-orders/${encodeURIComponent(id)}/cancel`, token, {
        method: 'POST',
    }, false)
}

/** 将确认后的赎回申请标记为已到账。 */
export function settleTradeOrder(token: string, id: string) {
    return requestJson<TradeOrderResponse>(`/api/trade-orders/${encodeURIComponent(id)}/settle`, token, {
        method: 'POST',
    }, false)
}

/** 读取组合按各基金资产报告折算的金额，差额保留负号。 */
export function getAllocation(token: string, signal?: AbortSignal) {
    return requestJson<AllocationResponse>('/api/assets/allocation', token, { signal })
}
