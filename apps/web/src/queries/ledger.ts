import type { IndustryView } from '@fundmanager/contracts'
import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
    cancelTradeOrder,
    confirmTradeOrder,
    createTrade,
    createTradeOrder,
    getAssets,
    getAssetIndustries,
    getAllocation,
    getFundPerformance,
    getIntradayHistory,
    getPosition,
    getProfitHistory,
    getProfitTrend,
    getTrades,
    getTradeOrders,
    settleTradeOrder,
} from '@/api/ledger'
import type {
    ConfirmTradeOrderRequest, CreateTradeOrderRequest, CreateTradeRequest, FundPerformanceQuery, ProfitTrendQuery,
} from '@fundmanager/contracts'
import type { LedgerSession } from '@/stores/session'
import type { ApiFailure } from '@/api/client'

function assetsQuery({ id, credential }: LedgerSession) {
    return queryOptions({
        queryKey: ['ledger', id, 'assets'],
        queryFn: ({ signal }) => getAssets(credential, signal),
        staleTime: Infinity,
    })
}

/** 按账本读取行业分布，交易和净值更新后与资产汇总一起刷新。 */
export function useAssetIndustries(session: LedgerSession, view: IndustryView) {
    return useQuery({
        queryKey: ['ledger', session.id, 'asset-industries', view],
        queryFn: ({ signal }) => getAssetIndustries(session.credential, view, signal),
        staleTime: 30_000,
        refetchInterval: (query) => query.state.data?.funds.some((fund) => !fund.reportDate) ? 30_000 : 5 * 60_000,
    })
}

function tradesQuery({ id, credential }: LedgerSession) {
    return queryOptions({
        queryKey: ['ledger', id, 'trades'],
        queryFn: ({ signal }) => getTrades(credential, signal),
        staleTime: Infinity,
    })
}

function tradeOrdersQuery({ id, credential }: LedgerSession) {
    return queryOptions({
        queryKey: ['ledger', id, 'trade-orders'],
        queryFn: ({ signal }) => getTradeOrders(credential, signal),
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
                return await getPosition(session.credential, fundCode ?? '', signal)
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
        queryFn: ({ signal }) => getProfitHistory(session.credential, fundCode ?? '', undefined, signal),
        enabled: fundCode !== null,
        staleTime: Infinity,
        refetchInterval: 5 * 60_000,
    })

    function refresh() {
        return client.invalidateQueries({ queryKey: ['ledger', session.id] })
    }

    const tradeMutation = useMutation({
        mutationFn: ({ trade, idempotencyKey }: { trade: CreateTradeRequest; idempotencyKey: string }) => (
            createTrade(session.credential, trade, idempotencyKey)
        ),
        onSuccess: refresh,
    })

    const createTradeOrderMutation = useMutation({
        mutationFn: ({ order, idempotencyKey }: { order: CreateTradeOrderRequest; idempotencyKey: string }) => (
            createTradeOrder(session.credential, order, idempotencyKey)
        ),
        onSuccess: refresh,
    })
    const confirmTradeOrderMutation = useMutation({
        mutationFn: ({ id, confirmation }: { id: string; confirmation: ConfirmTradeOrderRequest }) => (
            confirmTradeOrder(session.credential, id, confirmation)
        ),
        onSuccess: refresh,
    })
    const cancelTradeOrderMutation = useMutation({
        mutationFn: (id: string) => cancelTradeOrder(session.credential, id),
        onSuccess: refresh,
    })
    const settleTradeOrderMutation = useMutation({
        mutationFn: (id: string) => settleTradeOrder(session.credential, id),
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

/** 将走势缓存限定到当前账本、基金和时间范围，交易变更时随账本一起刷新。 */
export function useProfitTrend(session: LedgerSession, fundCode: string, query: ProfitTrendQuery) {
    return useQuery({
        queryKey: ['ledger', session.id, 'profit-trend', fundCode, query],
        queryFn: ({ signal }) => getProfitTrend(session.credential, fundCode, query, signal),
        refetchInterval: query.period === 'today' ? 60_000 : 5 * 60_000,
    })
}

/** 基金历史按区间和粒度缓存，避免切换指标时重新采集。 */
export function useFundPerformance(session: LedgerSession, fundCode: string, query: FundPerformanceQuery) {
    return useQuery({
        queryKey: ['ledger', session.id, 'funds', fundCode, 'performance', query],
        queryFn: ({ signal }) => getFundPerformance(session.credential, fundCode, query, signal),
        staleTime: 5 * 60_000,
    })
}

/** 自动选择的交易日随日历变化，保留刷新以跟进当日采集。 */
export function useIntradayHistory(session: LedgerSession, fundCode: string, date?: string) {
    return useQuery({
        queryKey: ['ledger', session.id, 'intraday-history', fundCode, date],
        queryFn: ({ signal }) => getIntradayHistory(session.credential, fundCode, date, signal),
        refetchInterval: 5 * 60_000,
    })
}

/** 只在资产配置视图查询，跟随账本交易刷新。 */
export function useAllocation(session: LedgerSession) {
    return useQuery({
        queryKey: ['ledger', session.id, 'allocation'],
        queryFn: ({ signal }) => getAllocation(session.credential, signal),
        refetchInterval: (query) => query.state.data?.funds.some((fund) => !fund.reportDate) ? 30_000 : 5 * 60_000,
    })
}
