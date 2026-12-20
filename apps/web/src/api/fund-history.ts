import type {
    FundEventsResponse, FundKlinesQuery, FundKlinesResponse, FundNavHistoryQuery, FundNavHistoryResponse,
} from '@fundmanager/contracts'
import { requestJson } from '@/api/client'

function historyUrl(code: string, path: string, query: FundNavHistoryQuery | FundKlinesQuery) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== '') params.set(key, String(value))
    }
    return `/api/funds/${encodeURIComponent(code)}/${path}` + (params.size ? '?' + params : '')
}

/** 查询净值日明细，日期范围包含首尾，不随图表取点周期变化。 */
export function getFundNavHistory(token: string, code: string, query: FundNavHistoryQuery, signal: AbortSignal) {
    return requestJson<FundNavHistoryResponse>(historyUrl(code, 'nav-history', query), token, { signal })
}

/** 公开公告包含未到除息日的分红，不代表账本实际到账。 */
export function getFundEvents(token: string, code: string, signal: AbortSignal) {
    return requestJson<FundEventsResponse>(historyUrl(code, 'events', {}), token, { signal })
}

/** 请求后端按指定周期聚合的不复权日线，保留实际来源及成交量单位。 */
export function getFundKlines(token: string, code: string, query: FundKlinesQuery, signal: AbortSignal) {
    return requestJson<FundKlinesResponse>(historyUrl(code, 'klines', query), token, { signal })
}
