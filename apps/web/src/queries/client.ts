import { QueryCache, QueryClient } from '@tanstack/react-query'
import type { ApiFailure } from '@/api/client'
import { useSession } from '@/stores/session'

export const queryClient = new QueryClient({
    queryCache: new QueryCache({
        onError(error, query) {
            const { session, setSession } = useSession.getState()
            const [scope, id] = query.queryKey
            // 延迟返回的旧请求不得断开新连接，临时网络故障也不清理缓存。
            if (scope !== 'ledger' || !session || id !== session.id || (error as ApiFailure).status !== 401) return
            setSession(null)
            queryClient.removeQueries({ queryKey: ['ledger', id] })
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
