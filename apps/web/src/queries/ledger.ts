import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
    cancelTradeOrder,
    confirmTradeOrder,
    createTrade,
    createTradeOrder,
    getAssets,
    getPosition,
    getProfitHistory,
    getTrades,
    getTradeOrders,
    settleTradeOrder,
} from '@/api/ledger'
import type { ConfirmTradeOrderRequest, CreateTradeOrderRequest, CreateTradeRequest } from '@fundmanager/contracts'
import type { LedgerSession } from '@/stores/session'
import type { ApiFailure } from '@/api/client'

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

function tradeOrdersQuery({ id, token }: LedgerSession) {
    return queryOptions({
        queryKey: ['ledger', id, 'trade-orders'],
        queryFn: ({ signal }) => getTradeOrders(token, signal),
        staleTime: Infinity,
    })
}

/** 在进入账本页面前并行读取资产、交易和申请，任一失败都会清理此次会话缓存。 */
export async function prepareLedger(session: LedgerSession, client: QueryClient) {
    try {
        await Promise.all([
            client.fetchQuery(assetsQuery(session)),
            client.fetchQuery(tradesQuery(session)),
            client.fetchQuery(tradeOrdersQuery(session)),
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
    const tradeOrders = useQuery(tradeOrdersQuery(session))
    const position = useQuery({
        queryKey: ['ledger', session.id, 'position', fundCode],
        queryFn: async ({ signal }) => {
            try {
                return await getPosition(session.token, fundCode ?? '', signal)
            } catch (error) {
                // 最后一笔有效交易作废后清空缓存的旧持仓。
                if ((error as ApiFailure).status === 404) return null
                throw error
            }
        },
        enabled: fundCode !== null,
        refetchInterval: 5 * 60_000,
    })
    const profitHistory = useQuery({
        queryKey: ['ledger', session.id, 'profit-history', fundCode],
        queryFn: ({ signal }) => getProfitHistory(session.token, fundCode ?? '', undefined, signal),
        enabled: fundCode !== null,
        staleTime: Infinity,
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

    const createTradeOrderMutation = useMutation({
        mutationFn: ({ order, idempotencyKey }: { order: CreateTradeOrderRequest; idempotencyKey: string }) => (
            createTradeOrder(session.token, order, idempotencyKey)
        ),
        onSuccess: refresh,
    })
    const confirmTradeOrderMutation = useMutation({
        mutationFn: ({ id, confirmation }: { id: string; confirmation: ConfirmTradeOrderRequest }) => (
            confirmTradeOrder(session.token, id, confirmation)
        ),
        onSuccess: refresh,
    })
    const cancelTradeOrderMutation = useMutation({
        mutationFn: (id: string) => cancelTradeOrder(session.token, id),
        onSuccess: refresh,
    })
    const settleTradeOrderMutation = useMutation({
        mutationFn: (id: string) => settleTradeOrder(session.token, id),
        onSuccess: refresh,
    })

    const orderActions = {
        onCreateOrder: (order: CreateTradeOrderRequest, idempotencyKey: string) => (
            createTradeOrderMutation.mutateAsync({ order, idempotencyKey })
        ),
        onConfirmOrder: (id: string, confirmation: ConfirmTradeOrderRequest) => (
            confirmTradeOrderMutation.mutateAsync({ id, confirmation })
        ),
        onCancelOrder: (id: string) => cancelTradeOrderMutation.mutateAsync(id),
        onSettleOrder: (id: string) => settleTradeOrderMutation.mutateAsync(id),
        orderSubmitting: createTradeOrderMutation.isPending || confirmTradeOrderMutation.isPending
            || cancelTradeOrderMutation.isPending || settleTradeOrderMutation.isPending,
    }

    return { assets, trades, tradeOrders, position, profitHistory, refresh, tradeMutation, orderActions }
}
