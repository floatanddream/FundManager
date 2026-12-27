import type { LedgerCredential } from '@/stores/session'
import type { FundDisclosureResponse } from '@fundmanager/contracts'
import { requestJson } from './client'

/** 三个持仓视图共享同一份报告，切换报告期无需重新请求。 */
export function getFundDisclosure(credential: LedgerCredential, code: string, signal: AbortSignal) {
    return requestJson<FundDisclosureResponse>(`/api/funds/${encodeURIComponent(code)}/portfolio/summary`, credential, { signal })
}
