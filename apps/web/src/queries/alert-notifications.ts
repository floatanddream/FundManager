import type { AlertUnreadResponse } from '@fundmanager/contracts'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getAlertHistory, getAlertUnread, readAlertNotification, readAllAlertNotifications } from '@/api/alert-notifications'
import { useSession, type LedgerSession } from '@/stores/session'

function key(session: LedgerSession) {
    return ['ledger', session.id, 'alert-notifications'] as const
}

/** 未读数只查询已保存消息，页面关闭抽屉时仍定期更新。 */
export function useAlertUnread(session: LedgerSession, connected: boolean) {
    return useQuery({
        queryKey: [...key(session), 'unread'],
        queryFn: ({ signal }) => getAlertUnread(session.credential, signal),
        refetchInterval: connected ? false : 30_000,
    })
}

/** 抽屉打开后按基金与未读条件读取消息。 */
export function useAlertHistory(
    session: LedgerSession, fundCode: string, unreadOnly: boolean, open: boolean, connected: boolean,
) {
    return useInfiniteQuery({
        queryKey: [...key(session), 'history', fundCode, unreadOnly],
        queryFn: ({ pageParam, signal }) => getAlertHistory(session.credential, {
            fundCode: fundCode || undefined, unreadOnly, page: pageParam, pageSize: 20,
        }, signal),
        initialPageParam: 1,
        getNextPageParam: (last) => last.page * last.pageSize < last.total ? last.page + 1 : undefined,
        enabled: open,
        refetchInterval: open && !connected ? 30_000 : false,
        staleTime: 30_000,
        refetchOnWindowFocus: false,
    })
}

/** 串行标记已读并刷新历史，避免并发请求覆盖较新的未读数量。 */
export function useReadAlertNotifications(session: LedgerSession) {
    const client = useQueryClient()
    const mutation = useMutation({
        scope: { id: 'alert-read-' + session.id },
        mutationFn: (id: string | null) => id === null
            ? readAllAlertNotifications(session.credential) : readAlertNotification(session.credential, id),
        onSuccess: async (result) => {
            await client.cancelQueries({ queryKey: [...key(session), 'unread'] })
            if (useSession.getState().session?.id !== session.id) return
            client.setQueryData<AlertUnreadResponse>([...key(session), 'unread'], result)
            await client.invalidateQueries({ queryKey: [...key(session), 'history'] })
        },
    })
    return {
        read: (id: string) => mutation.mutate(id),
        readAll: () => mutation.mutate(null),
        error: mutation.error,
        pending: mutation.isPending,
        refresh: () => client.invalidateQueries({ queryKey: [...key(session), 'history'], refetchType: 'none' }),
    }
}
