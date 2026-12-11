import { queryOptions } from '@tanstack/react-query'
import { lookupFundName } from '@/api/funds'
import type { LedgerSession } from '@/stores/session'

/** 用账本会话和基金代码区分缓存，避免不同账本复用手填基金名称。 */
export function fundNameQuery({ id, token }: LedgerSession, code: string) {
    return queryOptions({
        queryKey: ['funds', id, 'name', code],
        queryFn: ({ signal }) => lookupFundName(token, code, signal),
        staleTime: 60 * 60 * 1000,
    })
}
