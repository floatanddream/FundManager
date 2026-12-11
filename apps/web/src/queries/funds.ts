import { queryOptions } from '@tanstack/react-query'
import { lookupFundName } from '@/api/funds'
import type { LedgerSession } from '@/stores/session'

export function fundNameQuery({ id, token }: LedgerSession, code: string) {
    return queryOptions({
        queryKey: ['funds', id, 'name', code],
        queryFn: ({ signal }) => lookupFundName(token, code, signal),
        staleTime: 60 * 60 * 1000,
    })
}
