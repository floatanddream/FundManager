import type {
    FundComparisonQuery, FundComparisonResponse, FundDrawdownResponse, FundIndicesResponse, FundPerformanceQuery
} from '@fundmanager/contracts'
import { requestJson } from './client'

function params(query: FundPerformanceQuery) {
    const result = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
        if (value) result.set(key, String(value))
    }
    return result
}

/** 目录仅提供可选参考指数，不代表具体基金的合同基准。 */
export function getFundIndices(token: string, signal: AbortSignal) {
    return requestJson<FundIndicesResponse>('/api/indices', token, { signal })
}

/** 共同区间与超额收益由后端确定，保留实际的首尾日期。 */
export function getFundComparison(token: string, code: string, query: FundComparisonQuery, signal: AbortSignal) {
    return requestJson<FundComparisonResponse>(`/api/funds/${encodeURIComponent(code)}/comparison?${params(query)}`, token, { signal })
}

/** 周期只影响绘图取点，回撤统计始终来自完整日序列。 */
export function getFundDrawdown(token: string, code: string, query: FundPerformanceQuery, signal: AbortSignal) {
    return requestJson<FundDrawdownResponse>(`/api/funds/${encodeURIComponent(code)}/drawdown?${params(query)}`, token, { signal })
}
