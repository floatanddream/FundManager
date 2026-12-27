import { useQuery } from '@tanstack/react-query'
import { getFundTradeMarkers } from '@/api/trade-markers'
import type { LedgerSession } from '@/stores/session'

/** 按账本和基金隔离缓存已确认交易，供走势图标记使用。 */
export function useFundTradeMarkers({ id, credential }: LedgerSession, fundCode: string, enabled = true) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', fundCode, 'trade-markers'],
        queryFn: ({ signal }) => getFundTradeMarkers(credential, fundCode, signal),
        staleTime: 60_000,
        enabled,
    })
}
