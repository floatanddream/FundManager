import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { createTrade, getAssets, getPosition, getTrades } from '@/api/ledger'
import type { CreateTradeRequest } from '@fundmanager/contracts'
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

/** 在进入账本页面前并行校验两项读取接口，任一失败都会清理此次会话缓存。 */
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

/** 绑定当前账本的查询和交易写入，保存后让活跃页面重新读取受影响的数据。 */
export function useLedger(session: LedgerSession, fundCode: string | null) {
    const client = useQueryClient()
    const assets = useQuery(assetsQuery(session))
    const trades = useQuery(tradesQuery(session))
    const position = useQuery({
        queryKey: ['ledger', session.id, 'position', fundCode],
        queryFn: ({ signal }) => getPosition(session.token, fundCode ?? '', signal),
        enabled: fundCode !== null,
        refetchInterval: 5 * 60_000,
    })

    function refresh() {
        return client.invalidateQueries({ queryKey: ['ledger', session.id] })
    }

    const tradeMutation = useMutation({
        mutationFn: ({ trade, idempotencyKey }: { trade: CreateTradeRequest; idempotencyKey: string }) => (
            createTrade(session.token, trade, idempotencyKey)
        ),
        onSuccess: refresh,
    })

    return { assets, trades, position, refresh, tradeMutation }
}
