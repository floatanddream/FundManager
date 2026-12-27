import { Sidebar, SidebarHeader, SidebarContent, SidebarFooter } from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'
import type { ReactNode } from 'react'
import { ArrowLeft, BellRing, ChartNoAxesCombined, BookOpenText, Landmark, LayoutDashboard, LogOut, RefreshCw, Search } from 'lucide-react'
import type { PositionResponse } from '@fundmanager/contracts'
import { navigate, type Route } from '@/app/routes'
import { IconButton } from '@/components/ui/icon-button'
import { ErrorNotice } from '@/components/ErrorNotice'
import { displayedFundName } from '@/lib/format'
import { NotificationBell } from '@/components/notifications/NotificationBell'
import { useSession } from '@/stores/session'
import { UserMenu } from '@/app/UserMenu'

const navigation = [
    { page: 'assets', label: '我的资产', icon: LayoutDashboard },
    { page: 'funds', label: '基金查询', icon: Search },
    { page: 'ledger', label: '交易账本', icon: BookOpenText },
    { page: 'analysis', label: '持仓分析', icon: ChartNoAxesCombined },
    { page: 'alerts', label: '预警设置', icon: BellRing },
] as const

/** 集中呈现账本导航、刷新和断开入口，让页面聚焦各自的业务内容。 */
export function AppLayout({ route, currentPosition, refreshing, submitting, error, refreshData, onDisconnect, children }: {
    route: Route

    currentPosition: PositionResponse | undefined

    refreshing: boolean

    submitting: boolean

    error: string | undefined

    refreshData: () => void

    onDisconnect: () => void

    children: ReactNode
}) {
    const detail = route.page === 'fundDetail'
    const session = useSession((state) => state.session)
    const activeLabel = route.page === 'settings' ? '账号设置'
        : detail ? '基金详情' : navigation.find((entry) => entry.page === route.page)?.label ?? '资产详情'
    const origin = window.history.state?.originPage
    const backLabel = detail ? (origin === 'position' ? '资产详情' : '基金查询')
        : (origin === 'fundDetail' ? '基金详情' : '我的资产')
    const source = route.page === 'funds' || detail ? '基金目录' : '账本数据'
    return (
        <div className="app-shell">
            <Sidebar className="sidebar">
                <SidebarHeader className="brand-lockup flex-row">
                    <div className="brand-mark"><Landmark aria-hidden="true" /></div>
                    <div>
                        <strong>FundManager</strong>
                        <span>基金账本</span>
                    </div>
                </SidebarHeader>
                <SidebarContent>
                    <nav className="primary-nav" aria-label="主导航">
                        {navigation.map(({ page, label, icon: Icon }) => (
                            <Button variant="ghost"
                                aria-current={route.page === page ? 'page' : undefined}
                                key={page}
                                type="button"
                                className={`nav-link ${route.page === page ? 'is-active' : ''}`}
                                onClick={() => { if (route.page !== page) navigate({ page }) }}
                            >
                                <Icon aria-hidden="true" size={19} />
                                <span>{label}</span>
                            </Button>
                        ))}
                    </nav>
                </SidebarContent>
                <SidebarFooter className="sidebar-footer">
                    {session?.mode === 'account' ? <UserMenu /> : <>
                        <div className="connection-state"><span />账本已连接</div>
                        <Button variant="ghost" type="button" className="disconnect-button"
                            disabled={submitting || refreshing} onClick={onDisconnect}>
                            <LogOut aria-hidden="true" size={17} />
                            断开连接
                        </Button>
                    </>}
                </SidebarFooter>
            </Sidebar>

            <main className="main-area">
                <header className="topbar">
                    <div className="page-heading">
                        {route.page === 'position' || detail ? (
                            <IconButton
                                aria-label={'返回' + backLabel}
                                onClick={() => origin ? window.history.back() : navigate({ page: detail ? 'funds' : 'assets' })}
                            >
                                <ArrowLeft aria-hidden="true" />
                            </IconButton>
                        ) : null}
                        <div>
                            <h1>{activeLabel}</h1>
                            <p>{route.page === 'position' && currentPosition
                                ? `${displayedFundName(currentPosition)} · ${currentPosition.fundCode}`
                                : detail ? route.fundCode
                                : route.page === 'settings' ? '管理个人资料、密码和登录设备'
                                : route.page === 'analysis' ? '按确认净值分析当前持有的基金'
                                : route.page === 'alerts' ? '管理基金预警条件与行情'
                                : route.page === 'funds' ? '按类型、行业和概念查找基金' : '记录并核对您的基金投资'}</p>
                        </div>
                    </div>
                    <div className="topbar-actions">
                        {session?.mode === 'account' && <div className="mobile-user-menu"><UserMenu compact /></div>}
                        {route.page !== 'settings' && <div className="data-status"><span />{source}</div>}
                        {session && <NotificationBell key={session.id} session={session} />}
                        {route.page !== 'settings' && <IconButton
                            variant="outline"
                            aria-label={(refreshing ? '正在刷新' : '刷新') + source}
                            aria-busy={refreshing}
                            onClick={() => void refreshData()}
                            disabled={refreshing}
                        >
                            <RefreshCw aria-hidden="true" className={refreshing ? 'spin' : ''} />
                        </IconButton>}
                    </div>
                </header>

                <div className="page-content">
                    {error ? <ErrorNotice message={error} onRetry={() => void refreshData()} /> : null}
                    {children}
                </div>
            </main>
        </div>
    )
}
