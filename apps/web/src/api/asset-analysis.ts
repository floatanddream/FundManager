import { requestJson } from '@/api/client'
import type { AssetAnalysisPeriod, AssetAnalysisResponse } from '@fundmanager/contracts'

/** 查询当前账本指定区间的确认净值收益指标。 */
export function getAssetAnalysis(token: string, period: AssetAnalysisPeriod, signal?: AbortSignal) {
    return requestJson<AssetAnalysisResponse>('/api/assets/analysis?period=' + period, token, { signal })
}
