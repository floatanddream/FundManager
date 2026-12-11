import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent } from 'react'
import {
    ArrowDownLeft,
    ArrowLeft,
    ArrowUpRight,
    BadgeCheck,
    BookOpenText,
    CircleAlert,
    Clock3,
    Coins,
    Landmark,
    LayoutDashboard,
    LockKeyhole,
    LogOut,
    RefreshCw,
    Search,
    ShieldCheck,
    Wallet,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { validateTradeDraft, type TradeInput, type TradeType } from '@/lib/trade-form'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table'
import './App.css'

type Trade = TradeInput & {
    id: string
    cashAmount: number

    displayFundName?: string;    //基金目录名称(非必填)
}

type Position = {
    fundCode: string
    fundName: string

    displayFundName?: string;    //基金目录名称(非必填)

    shares: number
    cost: number
    nav: number
    navDate: string
    value: number
    holdingProfit: number
    realizedProfit: number
    navSource: 'confirmed' | 'trade'
}

type AssetSummary = {
    positions: Position[]
    totalValue: number
    totalCost: number
    holdingProfit: number
    realizedProfit: number
}

type PositionDetail = {
    position: Position
    trades: Trade[]
}

type Route =
    | { page: 'assets' }
    | { page: 'ledger' }
    | { page: 'position'; fundCode: string }

type ApiFailure = Error & { status?: number }

const emptyAssets: AssetSummary = {
    positions: [],
    totalValue: 0,
    totalCost: 0,
    holdingProfit: 0,
    realizedProfit: 0,
}

const currency = new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
})

const amount = new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
})

const quantity = new Intl.NumberFormat('zh-CN', {
    maximumFractionDigits: 6,
})

const unitPrice = new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
})

const percentage = new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
})

const navigation = [
    { page: 'assets', label: '我的资产', icon: LayoutDashboard },
    { page: 'ledger', label: '交易账本', icon: BookOpenText },
] as const

function readRoute(): Route {
    const route = window.location.hash.slice(1)
    if (route.startsWith('/position/')) {
        return { page: 'position', fundCode: decodeURIComponent(route.slice('/position/'.length)) }
    }
    if (route === '/ledger') {
        return { page: 'ledger' }
    }
    return { page: 'assets' }
}

function navigate(route: Route) {
    const path = route.page === 'position'
        ? `/position/${encodeURIComponent(route.fundCode)}`
        : `/${route.page}`
    window.location.hash = path
}

function localDate() {
    const now = new Date()
    const offset = now.getTimezoneOffset() * 60_000
    return new Date(now.getTime() - offset).toISOString().slice(0, 10)
}

function formatMoney(value: number) {
    return currency.format(value)
}

function formatAmount(value: number) {
    return amount.format(value)
}

function formatQuantity(value: number) {
    return quantity.format(value)
}

function formatProfit(value: number) {
    return `${value > 0 ? '+' : ''}${formatAmount(value)}`
}

function profitClass(value: number) {
    return value > 0 ? 'profit-positive' : value < 0 ? 'profit-negative' : 'profit-neutral'
}

function formatDate(value: string) {
    const date = new Date(`${value}T00:00:00`)
    if (Number.isNaN(date.getTime())) {
        return value
    }
    return new Intl.DateTimeFormat('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(date)
}

async function requestJson<T>(
    path: string,
    token: string,
    options: RequestInit = {},
    retry = true,
): Promise<T> {
    const attempts = retry ? 3 : 1
    let lastFailure: ApiFailure | undefined

    for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
            const headers = new Headers(options.headers)
            headers.set('Accept', 'application/json')
            headers.set('Authorization', `Bearer ${token}`)
            if (options.body) {
                headers.set('Content-Type', 'application/json')
            }
            const response = await fetch(path, {
                ...options,
                headers,
            })

            if (!response.ok) {
                let message = `请求失败（${response.status}）`
                try {
                    const payload = await response.json() as { msg?: string }
                    message = payload.msg ?? message
                } catch {
                    // 非 JSON 响应保留状态码提示。
                }
                const error = new Error(message) as ApiFailure
                error.status = response.status
                if (response.status >= 500 && attempt < attempts - 1) {
                    lastFailure = error
                    await new Promise((resolve) => window.setTimeout(resolve, 250 * 2 ** attempt))
                    continue
                }
                throw error
            }

            const payload = await response.json() as { code: string; data: T; msg: string }
            if (payload.code !== '0' || !('data' in payload)) {
                const error = new Error(payload.msg || '接口响应格式异常') as ApiFailure
                error.status = response.status
                throw error
            }
            return payload.data
        } catch (error) {
            const failure = error as ApiFailure
            if (failure.name === 'AbortError') {
                throw failure
            }
            if (failure.status !== undefined) {
                throw failure
            }
            lastFailure = failure
            if (attempt < attempts - 1) {
                await new Promise((resolve) => window.setTimeout(resolve, 250 * 2 ** attempt))
            }
        }
    }

    throw lastFailure ?? new Error('网络暂时不可用，请稍后重试')
}

function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
    return (
        <div className="notice notice-error" role="alert">
            <CircleAlert aria-hidden="true" size={18} />
            <span>{message}</span>
            {onRetry ? (
                <Button variant="ghost" size="sm" onClick={onRetry}>
                    <RefreshCw aria-hidden="true" />
                    重试
                </Button>
            ) : null}
        </div>
    )
}

function EmptyState({ title, description }: { title: string; description: string }) {
    return (
        <div className="empty-state">
            <div className="empty-state-icon"><Wallet aria-hidden="true" /></div>
            <strong>{title}</strong>
            <span>{description}</span>
        </div>
    )
}

function MetricCard({
    label,
    value,
    detail,
    icon: Icon,
    valueClass = '',
}: {
    label: string
    value: string
    detail?: string
    icon: typeof Wallet
    valueClass?: string
}) {
    return (
        <Card className="metric-card">
            <CardContent className="metric-content">
                <div className="metric-icon"><Icon aria-hidden="true" size={18} /></div>
                <span className="metric-label">{label}</span>
                <strong className={`metric-value ${valueClass}`}>{value}</strong>
                {detail ? <span className="metric-detail">{detail}</span> : null}
            </CardContent>
        </Card>
    )
}

function displayedFundName(fund: Pick<Position, 'fundName' | 'displayFundName'>) {
    return fund.displayFundName ?? fund.fundName
}

function App() {
    const [route, setRoute] = useState<Route>(readRoute)
    const [token, setToken] = useState('')
    const [tokenDraft, setTokenDraft] = useState('')
    const [connecting, setConnecting] = useState(false)
    const [connectionError, setConnectionError] = useState('')
    const [assets, setAssets] = useState<AssetSummary>(emptyAssets)
    const [trades, setTrades] = useState<Trade[]>([])
    const [positionDetail, setPositionDetail] = useState<PositionDetail | null>(null)
    const [detailLoading, setDetailLoading] = useState(false)
    const [loading, setLoading] = useState(false)
    const [refreshing, setRefreshing] = useState(false)
    const [error, setError] = useState('')
    const [search, setSearch] = useState('')
    const [tradeType, setTradeType] = useState<TradeType>('buy')
    const [form, setForm] = useState({
        fundCode: '',
        fundName: '',
        date: localDate(),
        shares: '',
        nav: '',
        fee: '0',
    })
    const [submitting, setSubmitting] = useState(false)
    const [submitError, setSubmitError] = useState('')
    const [lastFailedTrade, setLastFailedTrade] = useState<TradeInput | null>(null)
    const requestKey = useRef(crypto.randomUUID())
    const sessionEpoch = useRef(0)
    const preloadedToken = useRef('')
    const fundLookup = useRef<AbortController | null>(null)
    const [fundLookupMessage, setFundLookupMessage] = useState('')

    useEffect(() => () => fundLookup.current?.abort(), [])

    useEffect(() => {
        const syncRoute = () => setRoute(readRoute())
        window.addEventListener('hashchange', syncRoute)
        return () => window.removeEventListener('hashchange', syncRoute)
    }, [])

    useEffect(() => {
        if (!token) {
            return
        }
        if (preloadedToken.current === token) {
            preloadedToken.current = ''
            return
        }
        const controller = new AbortController()
        setLoading(true)
        setError('')

        Promise.all([
            requestJson<AssetSummary>('/api/assets', token, { signal: controller.signal }),
            requestJson<Trade[]>('/api/trades', token, { signal: controller.signal }),
        ])
            .then(([assetSummary, ledgerTrades]) => {
                setAssets(assetSummary)
                setTrades(ledgerTrades)
                setError('')
            })
            .catch((failure: ApiFailure) => {
                if (failure.name !== 'AbortError') {
                    setError(failure.message || '账本读取失败，请重试')
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoading(false)
                }
            })

        return () => controller.abort()
    }, [token])

    useEffect(() => {
        if (!token || route.page !== 'position') {
            setPositionDetail(null)
            setDetailLoading(false)
            return
        }

        const controller = new AbortController()
        setPositionDetail(null)
        setDetailLoading(true)
        requestJson<PositionDetail>(
            `/api/assets/${encodeURIComponent(route.fundCode)}`,
            token,
            { signal: controller.signal },
        )
            .then(setPositionDetail)
            .catch((failure: ApiFailure) => {
                if (failure.name !== 'AbortError') {
                    setPositionDetail(null)
                    setError(failure.message || '基金资产详情读取失败')
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setDetailLoading(false)
                }
            })

        return () => controller.abort()
    }, [route, token])

    const currentPosition = route.page === 'position'
        ? assets.positions.find((position) => position.fundCode === route.fundCode)
        : undefined

    const filteredPositions = assets.positions.filter((position) => {
        const query = search.trim().toLocaleLowerCase()
        return !query
            || position.fundCode.toLocaleLowerCase().includes(query)
            || displayedFundName(position).toLocaleLowerCase().includes(query)
    })

    const filteredTrades = trades.filter((trade) => {
        const query = search.trim().toLocaleLowerCase()
        return !query
            || trade.fundCode.toLocaleLowerCase().includes(query)
            || displayedFundName(trade).toLocaleLowerCase().includes(query)
    })
    const estimatedPositionCount = assets.positions.filter((position) => position.navSource === 'trade').length

    async function refreshData() {
        if (!token) {
            return
        }
        const requestedToken = token
        const requestedEpoch = sessionEpoch.current
        setRefreshing(true)
        setError('')
        try {
            const [assetSummary, ledgerTrades] = await Promise.all([
                requestJson<AssetSummary>('/api/assets', requestedToken),
                requestJson<Trade[]>('/api/trades', requestedToken),
            ])
            if (requestedEpoch !== sessionEpoch.current) {
                return
            }
            setAssets(assetSummary)
            setTrades(ledgerTrades)
            if (route.page === 'position') {
                const detail = await requestJson<PositionDetail>(
                    `/api/assets/${encodeURIComponent(route.fundCode)}`,
                    requestedToken,
                )
                if (requestedEpoch !== sessionEpoch.current) {
                    return
                }
                setPositionDetail(detail)
            }
        } catch (failure) {
            if (requestedEpoch === sessionEpoch.current) {
                setError((failure as Error).message || '刷新失败，请重试')
            }
        } finally {
            if (requestedEpoch === sessionEpoch.current) {
                setRefreshing(false)
            }
        }
    }

    function updateForm(field: keyof typeof form, value: string) {
        setForm((current) => ({ ...current, [field]: value }))
        requestKey.current = crypto.randomUUID()
        setLastFailedTrade(null)
        setSubmitError('')
    }

    function updateFundCode(value: string) {
        const code = value.trim()
        if (code === form.fundCode.trim()) {
            updateForm('fundCode', value)
            return
        }
        fundLookup.current?.abort()
        updateForm('fundCode', value)
        setForm((current) => ({ ...current, fundName: '' }))
        setFundLookupMessage('')
        if (!token || !/^\d{6}$/.test(code)) {
            return
        }

        const controller = new AbortController()
        fundLookup.current = controller
        const epoch = sessionEpoch.current
        const timer = window.setTimeout(async () => {
            setFundLookupMessage('正在查询基金名称…')
            try {
                const result = await requestJson<{ fundName: string }>(
                    `/api/funds/${code}/name`, token, { signal: controller.signal }, false,
                )
                if (!controller.signal.aborted && epoch === sessionEpoch.current) {
                    updateForm('fundName', result.fundName)
                    setFundLookupMessage('已自动填入基金名称')
                }
            } catch (error) {
                if (!controller.signal.aborted && epoch === sessionEpoch.current) {
                    const status = (error as ApiFailure).status
                    setFundLookupMessage(status === 404
                        ? '未查到基金名称，请手动填写'
                        : '暂时无法查询基金名称，请手动填写')
                }
            }
        }, 250)
        controller.signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true })
    }

    async function recordTrade(
        event: FormEvent<HTMLFormElement> | MouseEvent<HTMLButtonElement>,
        retryTrade?: TradeInput,
    ) {
        event.preventDefault()
        if (!token || submitting) {
            return
        }

        let trade = retryTrade
        if (!trade) {
            const validation = validateTradeDraft(form, tradeType)
            if (!validation.trade) {
                setSubmitError(validation.error)
                return
            }
            trade = validation.trade
        }

        setSubmitting(true)
        setSubmitError('')
        const requestedEpoch = sessionEpoch.current
        const requestedToken = token
        try {
            await requestJson<Trade>('/api/trades', requestedToken, {
                method: 'POST',
                headers: { 'Idempotency-Key': requestKey.current },
                body: JSON.stringify(trade),
            }, false)
            if (requestedEpoch !== sessionEpoch.current) {
                return
            }
            setLastFailedTrade(null)
            requestKey.current = crypto.randomUUID()
            fundLookup.current?.abort()
            setFundLookupMessage('')
            setForm((current) => ({
                ...current,
                fundCode: '',
                fundName: '',
                shares: '',
                nav: '',
                fee: '0',
            }))
            await refreshData()
        } catch (failure) {
            if (requestedEpoch !== sessionEpoch.current) {
                return
            }
            const apiFailure = failure as ApiFailure
            setLastFailedTrade(apiFailure.status !== undefined && apiFailure.status < 500 ? null : trade)
            setSubmitError((failure as Error).message || '记录交易失败。可以重试上次提交。')
        } finally {
            setSubmitting(false)
        }
    }

    function connectLedger(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const value = tokenDraft.trim()
        if (!value || connecting) {
            return
        }
        setConnecting(true)
        setConnectionError('')
        Promise.all([
            requestJson<AssetSummary>('/api/assets', value),
            requestJson<Trade[]>('/api/trades', value),
        ])
            .then(([assetSummary, ledgerTrades]) => {
                sessionEpoch.current += 1
                preloadedToken.current = value
                setAssets(assetSummary)
                setTrades(ledgerTrades)
                setError('')
                setToken(value)
                setTokenDraft('')
                navigate({ page: 'assets' })
            })
            .catch((failure: Error) => {
                setConnectionError(failure.message || '无法连接账本，请检查令牌和服务状态。')
            })
            .finally(() => setConnecting(false))
    }

    function changeRoute(nextRoute: Route) {
        setError('')
        setSearch('')
        navigate(nextRoute)
    }

    const activeLabel = route.page === 'position'
        ? '资产详情'
        : route.page === 'ledger'
            ? '交易账本'
            : '我的资产'

    if (!token) {
        return (
            <main className="connect-screen">
                <Card className="connect-card">
                    <CardHeader>
                        <div className="brand-mark"><Landmark aria-hidden="true" /></div>
                        <CardTitle>连接您的账本</CardTitle>
                        <p>输入服务端配置的个人访问令牌，开始查看交易与持仓。</p>
                    </CardHeader>
                    <CardContent>
                        <form className="connect-form" onSubmit={connectLedger}>
                            <label htmlFor="ledger-token">访问令牌</label>
                            <Input
                                id="ledger-token"
                                type="password"
                                autoComplete="current-password"
                                value={tokenDraft}
                                onChange={(event) => setTokenDraft(event.target.value)}
                                placeholder="输入个人访问令牌"
                                required
                            />
                            {connectionError ? <ErrorNotice message={connectionError} /> : null}
                            <Button type="submit" className="connect-button" disabled={connecting}>
                                {connecting ? <RefreshCw aria-hidden="true" className="spin" /> : <LockKeyhole aria-hidden="true" />}
                                {connecting ? '正在验证账本…' : '连接账本'}
                            </Button>
                            <span className="privacy-note">
                                <ShieldCheck aria-hidden="true" size={15} />
                                令牌仅保存在当前页面内存中
                            </span>
                        </form>
                    </CardContent>
                </Card>
            </main>
        )
    }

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
                            onClick={() => changeRoute({ page })}
                        >
                            <Icon aria-hidden="true" size={19} />
                            <span>{label}</span>
                        </button>
                    ))}
                </nav>
                <div className="sidebar-footer">
                    <div className="connection-state"><span />账本已连接</div>
                    <button type="button" className="disconnect-button" disabled={submitting || refreshing} onClick={() => {
                        sessionEpoch.current += 1
                        fundLookup.current?.abort()
                        setFundLookupMessage('')
                        setForm((current) => ({ ...current, fundCode: '', fundName: '' }))
                        requestKey.current = crypto.randomUUID()
                        setLastFailedTrade(null)
                        setToken('')
                        setAssets(emptyAssets)
                        setTrades([])
                        setPositionDetail(null)
                        setDetailLoading(false)
                        setError('')
                        navigate({ page: 'assets' })
                    }}>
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
                                onClick={() => changeRoute({ page: 'assets' })}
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
                            disabled={refreshing || loading}
                        >
                            <RefreshCw aria-hidden="true" className={refreshing ? 'spin' : ''} />
                            刷新
                        </Button>
                    </div>
                </header>

                <div className="page-content">
                    {error ? <ErrorNotice message={error} onRetry={() => void refreshData()} /> : null}
                    {route.page === 'assets' ? (
                        <>
                            <div className="metric-grid">
                                <MetricCard
                                    label="总市值"
                                    value={formatMoney(assets.totalValue)}
                                    detail={`${assets.positions.length} 只持有基金`}
                                    icon={Wallet}
                                />
                                <MetricCard
                                    label="持仓成本"
                                    value={formatMoney(assets.totalCost)}
                                    detail="当前持仓成本"
                                    icon={Coins}
                                />
                                <MetricCard
                                    label="持有盈亏"
                                    value={formatMoney(assets.holdingProfit)}
                                    detail="按已返回净值计算"
                                    icon={ArrowUpRight}
                                    valueClass={profitClass(assets.holdingProfit)}
                                />
                                <MetricCard
                                    label="已实现盈亏"
                                    value={formatMoney(assets.realizedProfit)}
                                    detail="已完成赎回等交易"
                                    icon={BadgeCheck}
                                    valueClass={profitClass(assets.realizedProfit)}
                                />
                                <MetricCard
                                    label="累计盈亏"
                                    value={formatMoney(assets.holdingProfit + assets.realizedProfit)}
                                    detail="持有盈亏 + 已实现盈亏"
                                    icon={ArrowUpRight}
                                    valueClass={profitClass(assets.holdingProfit + assets.realizedProfit)}
                                />
                            </div>
                        {estimatedPositionCount > 0 ? (
                            <div className="notice notice-estimate">
                                <Clock3 aria-hidden="true" size={17} />
                                <span>
                                    {estimatedPositionCount} 只基金暂按最近交易净值估算市值和持有盈亏，确认净值更新后会自动替换。
                                </span>
                            </div>
                        ) : null}

                            <section className="asset-layout">
                                <Card className="panel-card holdings-panel">
                                    <CardHeader className="panel-header">
                                        <div>
                                            <CardTitle>当前持仓</CardTitle>
                                            <p>点击基金查看份额、成本与相关交易</p>
                                        </div>
                                        <div className="search-field">
                                            <Search aria-hidden="true" size={17} />
                                            <Input
                                                aria-label="搜索基金名称或代码"
                                                value={search}
                                                onChange={(event) => setSearch(event.target.value)}
                                                placeholder="搜索基金名称或代码"
                                            />
                                        </div>
                                    </CardHeader>
                                    <CardContent className="table-container">
                                        {loading ? (
                                            <div className="loading-state"><span className="spinner" />正在读取账本…</div>
                                        ) : filteredPositions.length === 0 ? (
                                            <EmptyState
                                                title={search ? '没有找到匹配基金' : '账本里还没有持仓'}
                                                description={search ? '检查基金名称或代码后再试。' : '在交易账本记录一笔已确认申购后，持仓会显示在这里。'}
                                            />
                                        ) : (
                                            <Table>
                                                <TableHeader>
                                                    <TableRow>
                                                        <TableHead>基金</TableHead>
                                                        <TableHead className="numeric-cell">市值</TableHead>
                                                        <TableHead className="numeric-cell">持有盈亏</TableHead>
                                                        <TableHead className="numeric-cell">收益率</TableHead>
                                                        <TableHead><span className="visually-hidden">打开</span></TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {filteredPositions.map((position) => {
                                                        const yieldRate = position.cost === 0
                                                            ? 0
                                                            : position.holdingProfit / position.cost * 100
                                                        const openPosition = () => changeRoute({
                                                            page: 'position',
                                                            fundCode: position.fundCode,
                                                        })
                                                        const openWithKeyboard = (event: KeyboardEvent<HTMLTableRowElement>) => {
                                                            if (event.key === 'Enter' || event.key === ' ') {
                                                                event.preventDefault()
                                                                openPosition()
                                                            }
                                                        }
                                                        return (
                                                            <TableRow
                                                                key={position.fundCode}
                                                                className="clickable-row"
                                                                tabIndex={0}
                                                                aria-label={`查看 ${displayedFundName(position)} 资产详情`}
                                                                onClick={openPosition}
                                                                onKeyDown={openWithKeyboard}
                                                            >
                                                                <TableCell>
                                                                    <span className="fund-name">{displayedFundName(position)}</span>
                                                                    <span className="fund-code">
                                                                        {position.fundCode}
                                                                        {position.navSource === 'trade' ? (
                                                                            <span className="estimate-inline"> · 估算</span>
                                                                        ) : null}
                                                                    </span>
                                                                </TableCell>
                                                                <TableCell className="numeric-cell">
                                                                    {formatMoney(position.value)}
                                                                </TableCell>
                                                                <TableCell
                                                                    className={`numeric-cell ${profitClass(position.holdingProfit)}`}
                                                                >
                                                                    {formatProfit(position.holdingProfit)}
                                                                </TableCell>
                                                                <TableCell
                                                                    className={`numeric-cell ${profitClass(position.holdingProfit)}`}
                                                                >
                                                                    {yieldRate > 0 ? '+' : ''}{percentage.format(yieldRate)}%
                                                                </TableCell>
                                                                <TableCell className="row-chevron">›</TableCell>
                                                            </TableRow>
                                                        )
                                                    })}
                                                </TableBody>
                                            </Table>
                                        )}
                                        {filteredPositions.length > 0 ? (
                                            <div className="table-summary">
                                                <span>合计 · {assets.positions.length} 只基金</span>
                                                <strong>{formatMoney(assets.totalValue)}</strong>
                                                <strong className={profitClass(assets.holdingProfit)}>
                                                    {formatProfit(assets.holdingProfit)}
                                                </strong>
                                            </div>
                                        ) : null}
                                    </CardContent>
                                </Card>

                                <div className="side-panels">
                                    <Card className="panel-card">
                                        <CardHeader className="panel-header compact-header">
                                            <div>
                                                <CardTitle>行业分布</CardTitle>
                                                <p>按持有基金披露的底层行业汇总</p>
                                            </div>
                                        </CardHeader>
                                        <CardContent>
                                            <EmptyState
                                                title="行业披露数据尚未接入"
                                                description="当前接口只返回持仓和净值，行业占比暂时无法计算。"
                                            />
                                        </CardContent>
                                    </Card>
                                    <Card className="panel-card recent-panel">
                                        <CardHeader className="panel-header compact-header">
                                            <div>
                                                <CardTitle>最近交易</CardTitle>
                                                <p>账本中最近记录的已确认交易</p>
                                            </div>
                                            <Button variant="ghost" size="sm" onClick={() => changeRoute({ page: 'ledger' })}>
                                                查看全部
                                            </Button>
                                        </CardHeader>
                                        <CardContent>
                                            {trades.length === 0 ? (
                                                <div className="small-empty">暂无交易记录</div>
                                            ) : (
                                                <div className="recent-list">
                                                    {trades.slice(0, 4).map((trade) => (
                                                        <div className="recent-item" key={trade.id}>
                                                            <div className={`trade-type-icon ${trade.type}`}>
                                                                {trade.type === 'buy'
                                                                    ? <ArrowDownLeft aria-hidden="true" size={17} />
                                                                    : <ArrowUpRight aria-hidden="true" size={17} />}
                                                            </div>
                                                            <div className="recent-name">
                                                                <strong>{displayedFundName(trade)}</strong>
                                                                <span>{formatDate(trade.date)}</span>
                                                            </div>
                                                            <span className="recent-action">{trade.type === 'buy' ? '申购' : '赎回'}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </CardContent>
                                    </Card>
                                </div>
                            </section>
                        </>
                    ) : null}

                    {route.page === 'ledger' ? (
                        <div className="ledger-layout">
                            <Card className="panel-card trade-form-panel">
                                <CardHeader className="panel-header">
                                    <div>
                                        <CardTitle>记录已确认交易</CardTitle>
                                        <p>填写销售平台确认后的份额与单位净值</p>
                                    </div>
                                    <div className="confirmed-badge"><BadgeCheck aria-hidden="true" size={15} />已确认</div>
                                </CardHeader>
                                <CardContent>
                                    <RadioGroup
                                        aria-label="交易类型"
                                        value={tradeType}
                                        className="trade-segment"
                                        onValueChange={(value) => {
                                            if (value === 'buy' || value === 'sell') {
                                                setTradeType(value)
                                                requestKey.current = crypto.randomUUID()
                                                setLastFailedTrade(null)
                                            }
                                        }}
                                    >
                                        <label className={`trade-option ${tradeType === 'buy' ? 'selected' : ''}`}>
                                            <RadioGroupItem value="buy" />
                                            <span>申购</span>
                                        </label>
                                        <label className={`trade-option ${tradeType === 'sell' ? 'selected' : ''}`}>
                                            <RadioGroupItem value="sell" />
                                            <span>赎回</span>
                                        </label>
                                    </RadioGroup>
                                    <form className="trade-form" onSubmit={(event) => void recordTrade(event)}>
                                        <div className="field-grid">
                                            <div className="form-field">
                                                <label htmlFor="fund-code">基金代码</label>
                                                <Input
                                                    id="fund-code"
                                                    value={form.fundCode}
                                                    onChange={(event) => updateFundCode(event.target.value)}
                                                    placeholder="例如 001557"
                                                    autoComplete="off"
                                                    required
                                                />
                                            </div>
                                            <div className="form-field">
                                                <label htmlFor="fund-name">基金名称</label>
                                                <Input
                                                    id="fund-name"
                                                    value={form.fundName}
                                                    onChange={(event) => {
                                                        fundLookup.current?.abort()
                                                        setFundLookupMessage('')
                                                        updateForm('fundName', event.target.value)
                                                    }}
                                                    aria-describedby="fund-name-status"
                                                    placeholder="可自动填入，也可手动填写"
                                                    autoComplete="off"
                                                    required
                                                />
                                                <span id="fund-name-status" role="status" className="text-xs text-muted-foreground">
                                                    {fundLookupMessage}
                                                </span>
                                            </div>
                                            <div className="form-field">
                                                <label htmlFor="trade-date">确认日期</label>
                                                <Input
                                                    id="trade-date"
                                                    type="date"
                                                    value={form.date}
                                                    onChange={(event) => updateForm('date', event.target.value)}
                                                    required
                                                />
                                            </div>
                                            <div className="form-field">
                                                <label htmlFor="trade-shares">确认份额</label>
                                                <Input
                                                    id="trade-shares"
                                                    type="number"
                                                    min="0.000001"
                                                    step="0.000001"
                                                    inputMode="decimal"
                                                    value={form.shares}
                                                    onChange={(event) => updateForm('shares', event.target.value)}
                                                    placeholder="0.000000"
                                                    required
                                                />
                                            </div>
                                            <div className="form-field">
                                                <label htmlFor="trade-nav">成交单位净值</label>
                                                <Input
                                                    id="trade-nav"
                                                    type="number"
                                                    min="0.00000001"
                                                    step="0.00000001"
                                                    inputMode="decimal"
                                                    value={form.nav}
                                                    onChange={(event) => updateForm('nav', event.target.value)}
                                                    placeholder="0.00000000"
                                                    required
                                                />
                                            </div>
                                            <div className="form-field">
                                                <label htmlFor="trade-fee">手续费</label>
                                                <Input
                                                    id="trade-fee"
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    inputMode="decimal"
                                                    value={form.fee}
                                                    onChange={(event) => updateForm('fee', event.target.value)}
                                                    required
                                                />
                                            </div>
                                        </div>
                                        {submitError ? (
                                            <div className="form-error" role="alert">
                                                <CircleAlert aria-hidden="true" size={17} />
                                                <span>{submitError}</span>
                                                {lastFailedTrade ? (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={(event) => void recordTrade(event, lastFailedTrade)}
                                                        disabled={submitting}
                                                    >
                                                        使用同一请求编号重试
                                                    </Button>
                                                ) : null}
                                            </div>
                                        ) : null}
                                        <div className="trade-form-footer">
                                            <span>金额由确认份额、单位净值与手续费计算</span>
                                            <Button type="submit" disabled={submitting}>
                                                {submitting ? '正在保存…' : `记录${tradeType === 'buy' ? '申购' : '赎回'}`}
                                            </Button>
                                        </div>
                                    </form>
                                </CardContent>
                            </Card>

                            <Card className="panel-card ledger-list-panel">
                                <CardHeader className="panel-header">
                                    <div>
                                        <CardTitle>交易记录</CardTitle>
                                        <p>共 {trades.length} 笔已确认交易</p>
                                    </div>
                                    <div className="search-field small-search">
                                        <Search aria-hidden="true" size={17} />
                                        <Input
                                            aria-label="搜索交易基金名称或代码"
                                            value={search}
                                            onChange={(event) => setSearch(event.target.value)}
                                            placeholder="搜索基金"
                                        />
                                    </div>
                                </CardHeader>
                                <CardContent className="table-container">
                                    {loading ? (
                                        <div className="loading-state"><span className="spinner" />正在读取账本…</div>
                                    ) : filteredTrades.length === 0 ? (
                                        <EmptyState
                                            title={search ? '没有找到匹配交易' : '还没有交易记录'}
                                            description={search ? '检查基金名称或代码后再试。' : '记录一笔已确认申购或赎回后，交易明细会显示在这里。'}
                                        />
                                    ) : (
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>确认日期</TableHead>
                                                    <TableHead>基金</TableHead>
                                                    <TableHead>类型</TableHead>
                                                    <TableHead className="numeric-cell">份额</TableHead>
                                                    <TableHead className="numeric-cell">单位净值</TableHead>
                                                    <TableHead className="numeric-cell">手续费</TableHead>
                                                    <TableHead className="numeric-cell">实付 / 实收</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {filteredTrades.map((trade) => (
                                                    <TableRow key={trade.id}>
                                                        <TableCell className="date-cell">{formatDate(trade.date)}</TableCell>
                                                        <TableCell>
                                                            <span className="fund-name">{displayedFundName(trade)}</span>
                                                            <span className="fund-code">{trade.fundCode}</span>
                                                        </TableCell>
                                                        <TableCell>
                                                            <span className={`trade-pill ${trade.type}`}>
                                                                {trade.type === 'buy' ? '申购' : '赎回'}
                                                            </span>
                                                        </TableCell>
                                                        <TableCell className="numeric-cell">{formatQuantity(trade.shares)}</TableCell>
                                                        <TableCell className="numeric-cell">{unitPrice.format(trade.nav)}</TableCell>
                                                        <TableCell className="numeric-cell">{formatMoney(trade.fee)}</TableCell>
                                                        <TableCell className="numeric-cell strong-cell">
                                                            {formatMoney(trade.cashAmount)}
                                                        </TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    )}
                                </CardContent>
                            </Card>
                        </div>
                    ) : null}

                    {route.page === 'position' ? (
                        <PositionPage
                            detail={positionDetail}
                            position={currentPosition}
                            loading={detailLoading}
                            onOpenLedger={() => changeRoute({ page: 'ledger' })}
                        />
                    ) : null}
                </div>
            </main>
        </div>
    )
}

function PositionPage({
    detail,
    position,
    loading,
    onOpenLedger,
}: {
    detail: PositionDetail | null
    position: Position | undefined
    loading: boolean
    onOpenLedger: () => void
}) {
    const activePosition = detail?.position ?? position

    if (loading) {
        return <div className="loading-state detail-loading"><span className="spinner" />正在读取基金资产…</div>
    }

    if (!activePosition) {
        return (
            <Card className="panel-card detail-not-found">
                <EmptyState title="没有找到这只持仓基金" description="请从我的资产列表重新选择基金。" />
            </Card>
        )
    }

    const holdingYield = activePosition.cost === 0
        ? 0
        : activePosition.holdingProfit / activePosition.cost * 100

    return (
        <div className="position-page">
            <Card className="position-summary-card">
                <div className="position-summary-head">
                    <div>
                        <div className="position-name-row">
                            <h2>{displayedFundName(activePosition)}</h2>
                            <span className="fund-code large-code">{activePosition.fundCode}</span>
                        </div>
                        <span className="nav-source">
                            {activePosition.navSource === 'confirmed'
                                ? <><BadgeCheck aria-hidden="true" size={15} />确认净值 · {activePosition.navDate}</>
                                : <><Clock3 aria-hidden="true" size={15} />按最近交易净值估算 · {activePosition.navDate}</>}
                        </span>
                    </div>
                    <Button onClick={onOpenLedger}><BookOpenText aria-hidden="true" />查看交易账本</Button>
                </div>
                <div className="position-value-block">
                    <span>当前市值</span>
                    <strong>{formatMoney(activePosition.value)}</strong>
                </div>
                <div className="position-metrics">
                    <div><span>持有份额</span><strong>{formatQuantity(activePosition.shares)}</strong></div>
                    <div><span>持仓成本</span><strong>{formatMoney(activePosition.cost)}</strong></div>
                    <div><span>单位净值</span><strong>{unitPrice.format(activePosition.nav)}</strong></div>
                    <div>
                        <span>持有盈亏</span>
                        <strong className={profitClass(activePosition.holdingProfit)}>{formatProfit(activePosition.holdingProfit)}</strong>
                    </div>
                    <div>
                        <span>持有收益率</span>
                        <strong className={profitClass(activePosition.holdingProfit)}>
                            {holdingYield > 0 ? '+' : ''}{percentage.format(holdingYield)}%
                        </strong>
                    </div>
                    <div>
                        <span>已实现盈亏</span>
                        <strong className={profitClass(activePosition.realizedProfit)}>
                            {formatProfit(activePosition.realizedProfit)}
                        </strong>
                    </div>
                    <div>
                        <span>累计盈亏</span>
                        <strong className={profitClass(activePosition.holdingProfit + activePosition.realizedProfit)}>
                            {formatProfit(activePosition.holdingProfit + activePosition.realizedProfit)}
                        </strong>
                    </div>
                </div>
            </Card>

            <Card className="panel-card detail-history-card">
                <CardHeader className="panel-header">
                    <div>
                        <CardTitle>累计盈亏走势</CardTitle>
                        <p>当前持仓的个人收益变化</p>
                    </div>
                    <div className="period-options" aria-label="收益区间">
                        {['今日', '近1周', '近1月', '近3月', '持有以来'].map((period, index) => (
                            <button type="button" className={index === 4 ? 'selected' : ''} key={period} disabled={index !== 4}>
                                {period}
                            </button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="chart-empty">
                        <div className="chart-empty-mark"><Clock3 aria-hidden="true" /></div>
                        <strong>历史盈亏走势尚未接入</strong>
                        <span>当前 API 提供最新持仓和交易记录，历史每日净值与持仓快照接入后即可生成走势。</span>
                    </div>
                </CardContent>
            </Card>

            <Card className="panel-card position-trades-card">
                <CardHeader className="panel-header">
                    <div>
                        <CardTitle>交易记录</CardTitle>
                        <p>{detail?.trades.length ?? 0} 笔与此基金相关的已确认交易</p>
                    </div>
                </CardHeader>
                <CardContent className="table-container">
                    {!detail || detail.trades.length === 0 ? (
                        <EmptyState title="暂无交易记录" description="该基金尚无可展示的账本交易。" />
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>确认日期</TableHead>
                                    <TableHead>交易类型</TableHead>
                                    <TableHead className="numeric-cell">份额</TableHead>
                                    <TableHead className="numeric-cell">单位净值</TableHead>
                                    <TableHead className="numeric-cell">手续费</TableHead>
                                    <TableHead className="numeric-cell">实付 / 实收</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {detail.trades.map((trade) => (
                                    <TableRow key={trade.id}>
                                        <TableCell>{formatDate(trade.date)}</TableCell>
                                        <TableCell>
                                            <span className={`trade-pill ${trade.type}`}>
                                                {trade.type === 'buy' ? '申购' : '赎回'}
                                            </span>
                                        </TableCell>
                                        <TableCell className="numeric-cell">{formatQuantity(trade.shares)}</TableCell>
                                        <TableCell className="numeric-cell">{unitPrice.format(trade.nav)}</TableCell>
                                        <TableCell className="numeric-cell">{formatMoney(trade.fee)}</TableCell>
                                        <TableCell className="numeric-cell strong-cell">
                                            {formatMoney(trade.cashAmount)}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}

export default App
