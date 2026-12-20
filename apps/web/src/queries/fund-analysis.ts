import type { FundComparisonQuery, FundPerformanceQuery } from '@fundmanager/contracts'
import { useQuery } from '@tanstack/react-query'
import { getFundComparison, getFundDrawdown, getFundIndices } from '@/api/fund-analysis'
import type { LedgerSession } from '@/stores/session'

/** 参考指数目录在同一账本下跨基金复用，手动刷新可提前失效。 */
export function useFundIndices({ id, token }: LedgerSession) {
    return useQuery({
        queryKey: ['ledger', id, 'indices'],
        queryFn: ({ signal }) => getFundIndices(token, signal),
        staleTime: 3_600_000,
    })
}

/** 按参考指数和时间范围区分结果，切换时中止旧请求。 */
export function useFundComparison({ id, token }: LedgerSession, code: string, query: FundComparisonQuery) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', code, 'comparison', query],
        queryFn: ({ signal }) => getFundComparison(token, code, query, signal),
        staleTime: 300_000,
    })
}

/** 沿用净值走势的五分钟有效期与刷新范围。 */
export function useFundDrawdown({ id, token }: LedgerSession, code: string, query: FundPerformanceQuery) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', code, 'drawdown', query],
        queryFn: ({ signal }) => getFundDrawdown(token, code, query, signal),
        staleTime: 300_000,
    })
}
