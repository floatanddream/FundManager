import type { LedgerCredential } from '@/stores/session'
import { requestJson } from '@/api/client'
import type { AssetAnalysisPeriod, AssetAnalysisResponse } from '@fundmanager/contracts'

/** 查询当前账本指定区间的确认净值收益指标。 */
export function getAssetAnalysis(credential: LedgerCredential, period: AssetAnalysisPeriod, signal?: AbortSignal) {
    return requestJson<AssetAnalysisResponse>('/api/assets/analysis?period=' + period, credential, { signal })
}
