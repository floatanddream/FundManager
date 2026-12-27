import { lazy, Suspense, useState } from 'react'
import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import type { AssetSummaryResponse } from '@fundmanager/contracts'
import { AppLayout } from '@/app/AppLayout'
import { navigate, useRoute, type Route } from '@/app/routes'
import type { RecordTrade } from '@/components/TradeForm'
import { AssetsPage } from '@/pages/AssetsPage'
import { ConnectLedgerPage } from '@/pages/ConnectLedgerPage'
import { prepareLedger, useLedger } from '@/queries/ledger'
import { useSession, type LedgerSession } from '@/stores/session'
import './App.css'

const AssetAnalysisPage = lazy(() => import('@/pages/analysis/AssetAnalysisPage')
    .then((module) => ({ default: module.AssetAnalysisPage })))

const LedgerPage = lazy(() => import('@/pages/LedgerPage')
    .then((module) => ({ default: module.LedgerPage })))

const FundsPage = lazy(() => import('@/pages/funds/FundsPage')
    .then((module) => ({ default: module.FundsPage })))

const FundDetailPage = lazy(() => import('@/pages/funds/detail/FundDetailPage')
    .then((module) => ({ default: module.FundDetailPage })))

const PositionPage = lazy(() => import('@/pages/position/PositionPage')
    .then((module) => ({ default: module.PositionPage })))

const AlertsPage = lazy(() => import('@/pages/alerts/AlertsPage')
    .then((module) => ({ default: module.AlertsPage })))

const emptyAssets: AssetSummaryResponse = {
    positions: [],
    totalValue: 0,
    totalCost: 0,
    holdingProfit: 0,
    realizedProfit: 0,
    dailyProfit: null,
    profitDate: null,
    updatedCount: 0,
}

/** 先验证账本连接并预载初始数据，再渲染可访问账本的页面。 */
export default function App() {
    const route = useRoute()
    const session = useSession((state) => state.session)
    const setSession = useSession((state) => state.setSession)
    const client = useQueryClient()

    async function connect(token: string) {
        const next = { id: crypto.randomUUID(), token }
        await prepareLedger(next, client)
        if (route.page !== 'funds' && route.page !== 'fundDetail' && route.page !== 'analysis'
            && route.page !== 'alerts') navigate({ page: 'assets' })
        setSession(next)
    }

    return session
        ? <ConnectedLedger key={session.id} session={session} route={route} />
        : <ConnectLedgerPage onConnect={connect} />
}

function ConnectedLedger({ session, route }: { session: LedgerSession; route: Route }) {
    const fundQueries = { queryKey: ['ledger', session.id, 'funds'] }
    const marketPage = route.page === 'funds' || route.page === 'fundDetail'
    const fetchingFunds = useIsFetching(fundQueries)
    const alertQueries = { queryKey: ['ledger', session.id, 'alerts'] }
    const fetchingAlerts = useIsFetching(alertQueries)
    const fetchingAnalysis = useIsFetching({ predicate: (query) => query.queryKey[0] === 'ledger'
        && query.queryKey[1] === session.id && (query.queryKey[2] === 'asset-analysis'
            || query.queryKey[2] === 'asset-industries' || query.queryKey[2] === 'asset-overlap') })
    // 首次进入账本才加载表单，之后保持挂载以保留未提交的草稿。
    const [visitedLedger, setVisitedLedger] = useState(route.page === 'ledger')
    if (!visitedLedger && route.page === 'ledger') setVisitedLedger(true)
    const client = useQueryClient()
    const setSession = useSession((state) => state.setSession)
    const { assets, trades, tradeOrders, position, profitHistory, refresh, tradeMutation, orderActions } = useLedger(
        session, route.page === 'position' ? route.fundCode : null,
    )
    const assetData = assets.data ?? emptyAssets
    const tradeData = trades.data ?? []
    const currentPosition = route.page === 'position'
        ? position.data?.position ?? assetData.positions.find((item) => item.fundCode === route.fundCode)
        : undefined
    const refreshing = assets.isFetching || trades.isFetching || tradeOrders.isFetching || position.isFetching
        || profitHistory.isFetching
    const loading = assets.isPending || trades.isPending || tradeOrders.isPending
    const error = (assets.error ?? trades.error ?? tradeOrders.error ?? position.error)?.message
    const recordTrade: RecordTrade = async (trade, idempotencyKey) => {
        await tradeMutation.mutateAsync({ trade, idempotencyKey })
    }

    function disconnect() {
        client.clear()
        setSession(null)
        navigate({ page: 'assets' })
    }

    return (
        <AppLayout
            route={route}
            currentPosition={currentPosition}
            refreshing={marketPage ? fetchingFunds > 0 : route.page === 'analysis' ? fetchingAnalysis > 0
                : route.page === 'alerts' ? fetchingAlerts > 0 || assets.isFetching : refreshing}
            submitting={tradeMutation.isPending || orderActions.orderSubmitting}
            error={marketPage || route.page === 'analysis' || route.page === 'alerts' ? undefined : error}
            refreshData={() => void (marketPage ? client.invalidateQueries(fundQueries) : refresh())}
            onDisconnect={disconnect}
        >
            {route.page === 'assets'
                ? <AssetsPage assets={assetData} trades={tradeData} loading={loading} session={session} />
                : null}
            {route.page === 'analysis' && (
                <Suspense fallback={<div className="loading-state" role="status">正在加载持仓分析…</div>}>
                    <AssetAnalysisPage session={session} />
                </Suspense>
            )}
            {route.page === 'alerts' && (
                <Suspense fallback={<div className="loading-state" role="status">正在加载预警设置…</div>}>
                    <AlertsPage session={session} fundCode={route.fundCode} positions={assetData.positions} />
                </Suspense>
            )}
            {route.page === 'funds' && (
                <Suspense fallback={<div className="loading-state" role="status">正在加载基金查询…</div>}>
                    <FundsPage session={session} />
                </Suspense>
            )}
            {route.page === 'fundDetail' && (
                <Suspense fallback={<div className="loading-state" role="status">正在加载基金详情…</div>}>
                    <FundDetailPage key={route.fundCode} session={session} fundCode={route.fundCode}
                        availableShares={assetData.positions.find((item) => item.fundCode === route.fundCode)?.availableShares}
                        submitting={tradeMutation.isPending || orderActions.orderSubmitting}
                        onRecordTrade={recordTrade} onCreateOrder={orderActions.onCreateOrder} />
                </Suspense>
            )}
            {visitedLedger && (
                <Suspense fallback={route.page === 'ledger' ? <div className="loading-state" role="status">正在加载交易账本…</div> : null}>
                    <LedgerPage
                        trades={tradeData}
                        tradeOrders={tradeOrders.data ?? []}
                        loading={loading}
                        hidden={route.page !== 'ledger'}
                        submitting={tradeMutation.isPending}
                        onRecordTrade={recordTrade}
                        {...orderActions}
                    />
                </Suspense>
            )}
            {route.page === 'position' ? (
                <Suspense fallback={<div className="loading-state" role="status">正在加载资产详情…</div>}>
                    <PositionPage
                        key={route.fundCode}
                        detail={position.data ?? null}
                        profitHistory={profitHistory.data ?? null}
                        profitHistoryLoading={profitHistory.isPending}
                        profitHistoryError={profitHistory.error?.message}
                        session={session}
                        fundCode={route.fundCode}
                        position={currentPosition}
                        loading={position.isPending}
                        onOpenLedger={() => navigate({ page: 'ledger' })}
                        onRecordTrade={recordTrade}
                        submitting={tradeMutation.isPending}
                        tradeOrders={(tradeOrders.data ?? []).filter((order) => order.fundCode === route.fundCode)}
                        {...orderActions}
                    />
                </Suspense>
            ) : null}
        </AppLayout>
    )
}
