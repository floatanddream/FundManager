import type { FundKlinesQuery, FundNavHistoryQuery } from '@fundmanager/contracts'
import { useQuery } from '@tanstack/react-query'
import { getFundEvents, getFundKlines, getFundNavHistory } from '@/api/fund-history'
import type { LedgerSession } from '@/stores/session'

/** 按基金、日期与分页缓存明细，隐藏的表格不主动发起请求。 */
export function useFundNavHistory({ id, credential }: LedgerSession, code: string, query: FundNavHistoryQuery, enabled = true) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', code, 'nav-history', query],
        queryFn: ({ signal }) => getFundNavHistory(credential, code, query, signal),
        staleTime: 5 * 60_000,
        enabled,
    })
}

/** 图表和公告列表共享同一份查询结果，随基金详情的刷新操作失效。 */
export function useFundEvents({ id, credential }: LedgerSession, code: string, enabled = true) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', code, 'events'],
        queryFn: ({ signal }) => getFundEvents(credential, code, signal),
        staleTime: 5 * 60_000,
        enabled,
    })
}

/** 每个区间和周期独立缓存，切换时取消旧请求。 */
export function useFundKlines({ id, credential }: LedgerSession, code: string, query: FundKlinesQuery) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', code, 'klines', query],
        queryFn: ({ signal }) => getFundKlines(credential, code, query, signal),
        staleTime: 5 * 60_000,
    })
}
