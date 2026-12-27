import type { LedgerCredential } from '@/stores/session'
import type { FundDcaRequest } from '@fundmanager/contracts'
import { useMutation } from '@tanstack/react-query'
import { simulateFundDca } from '@/api/fund-dca'

/** 仅在用户确认测算时请求，结果保留在当前弹窗且不触发账本刷新。 */
export function useFundDca(credential: LedgerCredential, code: string) {
    return useMutation({ mutationFn: (input: FundDcaRequest) => simulateFundDca(credential, code, input) })
}
