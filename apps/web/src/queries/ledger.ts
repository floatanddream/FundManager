import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { createTrade, getAssets, getPosition, getTrades } from '@/api/ledger'
import type { TradeInput } from '@/lib/trade-form'
import type { LedgerSession } from '@/stores/session'

function assetsQuery({ id, token }: LedgerSession) {
    return queryOptions({
        queryKey: ['ledger', id, 'assets'],
        queryFn: ({ signal }) => getAssets(token, signal),
        staleTime: Infinity,
    })
}

function tradesQuery({ id, token }: LedgerSession) {
    return queryOptions({
        queryKey: ['ledger', id, 'trades'],
        queryFn: ({ signal }) => getTrades(token, signal),
        staleTime: Infinity,
    })
}

export async function prepareLedger(session: LedgerSession, client: QueryClient) {
    try {
        await Promise.all([
            client.fetchQuery(assetsQuery(session)),
            client.fetchQuery(tradesQuery(session)),
        ])
    } catch (error) {
        client.removeQueries({ queryKey: ['ledger', session.id] })
        throw error
    }
}

export function useLedger(session: LedgerSession, fundCode: string | null) {
    const client = useQueryClient()
    const assets = useQuery(assetsQuery(session))
    const trades = useQuery(tradesQuery(session))
    const position = useQuery({
        queryKey: ['ledger', session.id, 'position', fundCode],
        queryFn: ({ signal }) => getPosition(session.token, fundCode ?? '', signal),
        enabled: fundCode !== null,
    })

    function refresh() {
        return client.invalidateQueries({ queryKey: ['ledger', session.id] })
    }

    const tradeMutation = useMutation({
        mutationFn: ({ trade, idempotencyKey }: { trade: TradeInput; idempotencyKey: string }) => (
            createTrade(session.token, trade, idempotencyKey)
        ),
        onSuccess: refresh,
    })

    return { assets, trades, position, refresh, tradeMutation }
}
