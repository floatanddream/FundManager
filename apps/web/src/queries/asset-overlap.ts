import type { OverlapView } from '@fundmanager/contracts'
import { useQuery } from '@tanstack/react-query'
import { getAssetOverlap } from '@/api/asset-overlap'
import type { LedgerSession } from '@/stores/session'

/** 按账本和报告范围读取重叠股票，随账本刷新一并更新。 */
export function useAssetOverlap(session: LedgerSession, view: OverlapView) {
    return useQuery({
        queryKey: ['ledger', session.id, 'asset-overlap', view],
        queryFn: ({ signal }) => getAssetOverlap(session.credential, view, signal),
        staleTime: 30_000,
    })
}
