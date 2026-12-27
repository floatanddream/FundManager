import { useQuery } from '@tanstack/react-query'
import type { AssetAnalysisPeriod } from '@fundmanager/contracts'
import { getAssetAnalysis } from '@/api/asset-analysis'
import type { LedgerSession } from '@/stores/session'

/** 按账本会话和区间隔离收益指标缓存。 */
export function useAssetAnalysis(session: LedgerSession, period: AssetAnalysisPeriod) {
    return useQuery({
        queryKey: ['ledger', session.id, 'asset-analysis', period],
        queryFn: ({ signal }) => getAssetAnalysis(session.credential, period, signal),
        staleTime: 30_000,
    })
}
