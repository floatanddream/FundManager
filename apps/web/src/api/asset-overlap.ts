import type { LedgerCredential } from '@/stores/session'
import type { AssetOverlapResponse, OverlapView } from '@fundmanager/contracts'
import { requestJson } from '@/api/client'

/** 查询当前账本在指定披露范围内的直接重叠持股。 */
export function getAssetOverlap(credential: LedgerCredential, view: OverlapView, signal?: AbortSignal) {
    return requestJson<AssetOverlapResponse>('/api/assets/overlap?view=' + view, credential, { signal })
}
