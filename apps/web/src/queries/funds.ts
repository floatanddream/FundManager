import type { FundListQuery } from '@fundmanager/contracts'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { getFundFilters, getFundList, lookupFundName } from '@/api/funds'
import type { LedgerSession } from '@/stores/session'

/** 用账本会话和基金代码区分缓存，避免不同账本复用手填基金名称。 */
export function fundNameQuery({ id, token }: LedgerSession, code: string) {
    return queryOptions({
        queryKey: ['funds', id, 'name', code],
        queryFn: ({ signal }) => lookupFundName(token, code, signal),
        staleTime: 60 * 60 * 1000,
    })
}

/** 持有状态随交易改变，使用账本缓存前缀参与统一刷新。 */
export function useFundList({ id, token }: LedgerSession, query: FundListQuery) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', query],
        queryFn: ({ signal }) => getFundList(token, query, signal),
        staleTime: 60_000,
    })
}

/** 翻页时复用筛选项，手动刷新时重新读取。 */
export function useFundFilters({ id, token }: LedgerSession) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', 'filters'],
        queryFn: ({ signal }) => getFundFilters(token, signal),
        staleTime: 5 * 60_000,
    })
}
