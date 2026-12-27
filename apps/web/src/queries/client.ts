import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { ApiFailure } from '../api/client'
import { useSession } from '../stores/session'

export const meKey = ['auth', 'me'] as const
let connection: AbortController | undefined

/** 登录、换号后分配独立缓存空间，普通资料更新不重建账本。 */
export function connectAccount(userId: string) {
    const { session, setSession } = useSession.getState()
    if (session?.mode === 'account' && session.userId === userId) return
    clearLedger()
    connection = new AbortController()
    setSession({ mode: 'account', id: crypto.randomUUID(), userId, credential: connection.signal })
}

/** 先取消旧会话的请求及事件流，再移除个人数据。保留公开认证配置。 */
export function clearLedger(notice?: string) {
    connection?.abort()
    connection = undefined
    useSession.getState().setSession(null, notice)
    queryClient.removeQueries({ queryKey: ['ledger'] })
    queryClient.getMutationCache().clear()
    toast.dismiss()
}

/** 网络中断、原密码错误和请求来源错误均不代表登录过期。 */
export function sessionInvalid(error: ApiFailure) {
    return (error.status === 401 && error.errorCode !== 'INVALID_CREDENTIALS') || error.errorCode === 'ACCOUNT_DISABLED'
}

/** 已过期的请求不能清除后来登录的账号。 */
export function handleAccessError(error: ApiFailure, id?: unknown) {
    const { session } = useSession.getState()
    if (!session || !sessionInvalid(error)) return
    if (session.mode === 'legacy') {
        if (session.id === id) clearLedger()
        return
    }
    if (error.sessionSignal !== session.credential) return
    void queryClient.cancelQueries({ queryKey: meKey })
    queryClient.setQueryData(meKey, null)
    clearLedger(error.message)
}

export const queryClient = new QueryClient({
    queryCache: new QueryCache({
        onError(error, query) {
            const [scope, id] = query.queryKey
            if (scope === 'ledger') handleAccessError(error, id)
        },
    }),
    mutationCache: new MutationCache({
        onError(error) {
            handleAccessError(error)
        },
    }),
    defaultOptions: {
        queries: {
            retry: false,
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
        },
        mutations: {
            retry: false,
        },
    },
})
