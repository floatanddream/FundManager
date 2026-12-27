import { useQuery } from '@tanstack/react-query'
import { getFundDisclosure } from '@/api/fund-disclosure'
import type { LedgerSession } from '@/stores/session'

/** 已就绪的披露缓存五分钟，手动刷新基金详情时失效。后台采集期间轮询，离开页面自动停止。 */
export function useFundDisclosure({ id, credential }: LedgerSession, code: string) {
    return useQuery({
        queryKey: ['ledger', id, 'funds', code, 'disclosure'],
        queryFn: ({ signal }) => getFundDisclosure(credential, code, signal),
        staleTime: ({ state }) => state.data?.status === 'ready' ? 300_000 : 0,
        refetchInterval: ({ state }) => !state.error && state.data?.refreshing ? 2500 : false,
    })
}
