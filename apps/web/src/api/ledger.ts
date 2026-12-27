import type { LedgerCredential } from '@/stores/session'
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
export function getAssets(credential: LedgerCredential, signal?: AbortSignal) {
    return requestJson<AssetSummaryResponse>('/api/assets', credential, { signal })
}

/** 查询当前持仓按基金披露行业配置折算的组合行业分布。 */
export function getAssetIndustries(credential: LedgerCredential, view: IndustryView, signal?: AbortSignal) {
    return requestJson<AssetIndustriesResponse>('/api/assets/industries?view=' + view, credential, { signal })
}

/** 获取当前账本的已确认交易，顺序沿用服务端返回结果。 */
export function getTrades(credential: LedgerCredential, signal?: AbortSignal) {
    return requestJson<TradeListItem[]>('/api/trades', credential, { signal })
}

/** 获取单只基金的账本持仓及关联交易，基金代码作为路径参数编码。 */
export function getPosition(credential: LedgerCredential, fundCode: string, signal?: AbortSignal) {
    return requestJson<PositionDetailResponse>(`/api/assets/${encodeURIComponent(fundCode)}`, credential, { signal })
}

/** 查询基金的逐日收益明细，可按净值日期范围缩小结果。 */
export function getProfitHistory(
    credential: LedgerCredential,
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
        credential,
        { signal }
    )
}

/** 查询基金盈亏走势，按区间和数据粒度返回图表点。 */
export function getProfitTrend(
    credential: LedgerCredential,
    fundCode: string,
    query: ProfitTrendQuery,
    signal?: AbortSignal
) {
    const params = trendParams(query)
    return requestJson<ProfitTrendResponse>(
        `/api/assets/${encodeURIComponent(fundCode)}/trend?${params.toString()}`,
        credential,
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
export function getFundPerformance(credential: LedgerCredential, fundCode: string, query: FundPerformanceQuery, signal?: AbortSignal) {
    return requestJson<FundPerformanceResponse>(
        `/api/funds/${encodeURIComponent(fundCode)}/performance?${trendParams(query)}`, credential, { signal },
    )
}

/** 日期留空时由后端按北京时间选择交易日。 */
export function getIntradayHistory(credential: LedgerCredential, fundCode: string, date?: string, signal?: AbortSignal) {
    const suffix = date ? '?' + new URLSearchParams({ date }) : ''
    return requestJson<IntradayHistoryResponse>(
        `/api/assets/${encodeURIComponent(fundCode)}/intraday${suffix}`, credential, { signal },
    )
}

/** 提交已确认交易。原样重试时调用方须沿用同一个幂等键。 */
export function createTrade(credential: LedgerCredential, trade: CreateTradeRequest, idempotencyKey: string) {
    return requestJson<TradeResponse>('/api/trades', credential, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(trade),
    }, false)
}

/** 返回当前账本中的待确认交易和历史申请。 */
export function getTradeOrders(credential: LedgerCredential, signal?: AbortSignal) {
    return requestJson<TradeOrderResponse[]>('/api/trade-orders', credential, { signal })
}

/** 提交申购或赎回申请，网络重试时由幂等键避免重复创建。 */
export function createTradeOrder(credential: LedgerCredential, order: CreateTradeOrderRequest, idempotencyKey: string) {
    return requestJson<TradeOrderResponse>('/api/trade-orders', credential, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(order),
    }, false)
}

/** 根据销售平台确认单录入实际成交信息。 */
export function confirmTradeOrder(credential: LedgerCredential, id: string, confirmation: ConfirmTradeOrderRequest) {
    return requestJson<TradeOrderResponse>(`/api/trade-orders/${encodeURIComponent(id)}/confirm`, credential, {
        method: 'POST',
        body: JSON.stringify(confirmation),
    }, false)
}

/** 撤销仍待确认的申购或赎回申请。 */
export function cancelTradeOrder(credential: LedgerCredential, id: string) {
    return requestJson<TradeOrderResponse>(`/api/trade-orders/${encodeURIComponent(id)}/cancel`, credential, {
        method: 'POST',
    }, false)
}

/** 将确认后的赎回申请标记为已到账。 */
export function settleTradeOrder(credential: LedgerCredential, id: string) {
    return requestJson<TradeOrderResponse>(`/api/trade-orders/${encodeURIComponent(id)}/settle`, credential, {
        method: 'POST',
    }, false)
}

/** 读取组合按各基金资产报告折算的金额，差额保留负号。 */
export function getAllocation(credential: LedgerCredential, signal?: AbortSignal) {
    return requestJson<AllocationResponse>('/api/assets/allocation', credential, { signal })
}
