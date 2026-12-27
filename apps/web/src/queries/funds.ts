import type { FundListQuery } from '@fundmanager/contracts'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { getFundDetail, getFundFilters, getFundList, getFundReturns, lookupFundName } from '@/api/funds'
import type { LedgerSession } from '@/stores/session'

/** 用账本会话和基金代码区分缓存，避免不同账本复用手填基金名称。 */
export function fundNameQuery({ id, credential }: LedgerSession, code: string) {
    return queryOptions({
        queryKey: ['funds', id, 'name', code],
        queryFn: ({ signal }) => lookupFundName(credential, code, signal),
        staleTime: 60 * 60 * 1000,
    })
}

/** 持有状态随交易改变，使用账本缓存前缀参与统一刷新。 */
export function useFundList({ id, credential }: LedgerSession, query: FundListQuery) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', query],
        queryFn: ({ signal }) => getFundList(credential, query, signal),
        staleTime: 60_000,
    })
}

/** 翻页时复用筛选项，手动刷新时重新读取。 */
export function useFundFilters({ id, credential }: LedgerSession) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', 'filters'],
        queryFn: ({ signal }) => getFundFilters(credential, signal),
        staleTime: 5 * 60_000,
    })
}

/** 仅在服务端仍在采集时轮询，离开页面即停止。 */
export function useFundDetail({ id, credential }: LedgerSession, code: string) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', code, 'detail'],
        queryFn: ({ signal }) => getFundDetail(credential, code, signal),
        refetchInterval: ({ state }) => !state.error && state.data?.refreshing ? 1500 : false,
    })
}

/** 阶段表现单独缓存，允许档案与历史数据独立重试。 */
export function useFundReturns({ id, credential }: LedgerSession, code: string) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', code, 'returns'],
        queryFn: ({ signal }) => getFundReturns(credential, code, signal),
        staleTime: 5 * 60_000,
    })
}
