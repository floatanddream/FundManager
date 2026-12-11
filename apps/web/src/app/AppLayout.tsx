import type { ReactNode } from 'react'
import { ArrowLeft, BookOpenText, Landmark, LayoutDashboard, LogOut, RefreshCw } from 'lucide-react'
import type { PositionResponse } from '@fundmanager/contracts'
import { navigate, type Route } from '@/app/routes'
import { Button } from '@/components/ui/button'
import { ErrorNotice } from '@/components/ErrorNotice'
import { displayedFundName } from '@/lib/format'

const navigation = [
    { page: 'assets', label: '我的资产', icon: LayoutDashboard },
    { page: 'ledger', label: '交易账本', icon: BookOpenText },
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
    const activeLabel = route.page === 'position'
        ? '资产详情'
        : route.page === 'ledger'
            ? '交易账本'
            : '我的资产'
    return (
        <div className="app-shell">
            <aside className="sidebar">
                <div className="brand-lockup">
                    <div className="brand-mark"><Landmark aria-hidden="true" /></div>
                    <div>
                        <strong>FundManager</strong>
                        <span>基金账本</span>
                    </div>
                </div>
                <nav className="primary-nav" aria-label="主导航">
                    {navigation.map(({ page, label, icon: Icon }) => (
                        <button
                            key={page}
                            type="button"
                            className={`nav-link ${route.page === page ? 'is-active' : ''}`}
                            onClick={() => navigate({ page })}
                        >
                            <Icon aria-hidden="true" size={19} />
                            <span>{label}</span>
                        </button>
                    ))}
                </nav>
                <div className="sidebar-footer">
                    <div className="connection-state"><span />账本已连接</div>
                    <button type="button" className="disconnect-button" disabled={submitting || refreshing} onClick={onDisconnect}>
                        <LogOut aria-hidden="true" size={17} />
                        断开连接
                    </button>
                </div>
            </aside>

            <main className="main-area">
                <header className="topbar">
                    <div className="page-heading">
                        {route.page === 'position' ? (
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label="返回我的资产"
                                onClick={() => navigate({ page: 'assets' })}
                            >
                                <ArrowLeft aria-hidden="true" />
                            </Button>
                        ) : null}
                        <div>
                            <h1>{activeLabel}</h1>
                            <p>{route.page === 'position' && currentPosition
                                ? `${displayedFundName(currentPosition)} · ${currentPosition.fundCode}`
                                : '记录并核对您的基金投资'}</p>
                        </div>
                    </div>
                    <div className="topbar-actions">
                        <div className="data-status"><span />账本数据</div>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void refreshData()}
                            disabled={refreshing}
                        >
                            <RefreshCw aria-hidden="true" className={refreshing ? 'spin' : ''} />
                            刷新
                        </Button>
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
