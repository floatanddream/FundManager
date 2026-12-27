import type { LedgerCredential } from '@/stores/session'
import type { FundDcaRequest, FundDcaResponse } from '@fundmanager/contracts'
import { requestJson } from './client'

/** 费率以小数提交，仅返回模拟结果，不产生真实账本交易。 */
export function simulateFundDca(credential: LedgerCredential, code: string, input: FundDcaRequest) {
    return requestJson<FundDcaResponse>(`/api/funds/${encodeURIComponent(code)}/dca/simulate`, credential, {
        method: 'POST', body: JSON.stringify(input),
    }, false)
}
