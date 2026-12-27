import { useEffect, useRef, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { AuthSession } from '@fundmanager/contracts'
import { getAuthConfig } from '@/api/auth'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Spinner } from '@/components/ui/spinner'
import { ConnectLedgerPage } from '@/pages/ConnectLedgerPage'
import { LoginPage } from '@/pages/auth/LoginPage'
import { RegisterPage } from '@/pages/auth/RegisterPage'
import { acceptAccount, listenForAccountChange, useAccount } from '@/queries/auth'
import { connectAccount, meKey } from '@/queries/client'
import { prepareLedger } from '@/queries/ledger'
import { useSession, type LedgerSession } from '@/stores/session'
import { navigate, type Route } from './routes'

type GateProps = {
    route: Route;    //当前站内路由(必填)

    children: (session: LedgerSession) => ReactNode;    //已确认身份的业务页面(必填)
}

function Pending({ retry }: { retry?: () => void }) {
    return (
        <main className="grid min-h-dvh place-items-center px-6">
            {retry ? <ErrorNotice message="暂时无法连接认证服务，请检查网络后重试" onRetry={retry} />
                : <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                    <Spinner />正在确认登录状态…
                </div>}
        </main>
    )
}

/** 认证方式只由公开配置决定，账号服务失败时不回退到旧令牌。 */
export function AuthGate(props: GateProps) {
    const config = useQuery({
        queryKey: ['auth', 'config'],
        queryFn: ({ signal }) => getAuthConfig(signal),
        staleTime: Infinity,
    })
    if (!config.data) return <Pending retry={config.isError ? () => void config.refetch() : undefined} />
    return config.data.mode === 'legacy'
        ? <LegacyGate {...props} />
        : <AccountGate {...props} allowRegistration={config.data.allowRegistration} />
}

function LegacyGate({ children, route }: GateProps) {
    const { session, setSession } = useSession()
    const client = useQueryClient()
    const restricted = route.page === 'settings' || route.page === 'login' || route.page === 'register'
    useEffect(() => {
        if (restricted) navigate({ page: 'assets' })
    }, [restricted])

    async function connect(token: string) {
        const next: LedgerSession = { id: crypto.randomUUID(), mode: 'legacy', credential: token }
        await prepareLedger(next, client)
        if (route.page !== 'funds' && route.page !== 'fundDetail' && route.page !== 'analysis'
            && route.page !== 'alerts') navigate({ page: 'assets' })
        setSession(next)
    }

    return session?.mode === 'legacy' ? children(session) : <ConnectLedgerPage onConnect={connect} />
}

function AccountGate({ children, route, allowRegistration }: GateProps & { allowRegistration: boolean }) {
    const { session, notice } = useSession()
    const account = useAccount()
    const client = useQueryClient()
    const target = useRef<string | null>(null)
    const previousUser = useRef<string | undefined>(undefined)
    const authPage = route.page === 'login' || route.page === 'register'
    const register = route.page === 'register' && allowRegistration

    useEffect(listenForAccountChange, [])

    useEffect(() => {
        if (account.data === undefined || account.data !== client.getQueryData(meKey)) return
        if (account.data) {
            const switched = previousUser.current && previousUser.current !== account.data.user.id
            previousUser.current = account.data.user.id
            connectAccount(account.data.user.id)
            if (authPage || switched) {
                window.location.replace(switched ? '#/assets' : target.current ?? '#/assets')
                target.current = null
            }
        } else if (!authPage || (!register && route.page === 'register')) {
            // 只恢复首次匿名访问的站内地址，主动退出后不把原账号页面带给下一个用户。
            if (!previousUser.current && !authPage && window.location.hash.startsWith('#/')) target.current = window.location.hash
            window.location.replace('#/login')
        }
    }, [account.data, authPage, client, register, route.page])

    function signedIn(data: AuthSession) {
        if (register) target.current = null
        acceptAccount(data)
    }

    if (account.data === undefined) return <Pending retry={account.isError ? () => void account.refetch() : undefined} />
    if (!account.data) {
        if (register) return <RegisterPage onSuccess={signedIn} />
        return <LoginPage allowRegistration={allowRegistration} onSuccess={signedIn} notice={notice} />
    }
    if (authPage || session?.mode !== 'account' || session.userId !== account.data.user.id) return <Pending />
    return children(session)
}
