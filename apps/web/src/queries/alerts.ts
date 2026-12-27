import type { CreateAlertRuleRequest, UpdateAlertRuleRequest } from '@fundmanager/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createAlertRule, deleteAlertRule, getAlertFund, getAlertRules, refreshAlertFund, updateAlertRule } from '@/api/alerts'
import { handleAccessError } from './client'
import { getFundList } from '@/api/funds'
import { useSession, type LedgerSession } from '@/stores/session'

function alertKey(session: LedgerSession, target: string) {
    return ['ledger', session.id, 'alerts', target] as const
}

/** 在搜索页签中按已提交的关键词分页，输入过程中不发起查询。 */
export function useAlertSearch(session: LedgerSession, keyword: string, page: number, active: boolean) {
    return useQuery({
        queryKey: [...alertKey(session, 'fund-search'), keyword, page],
        queryFn: ({ signal }) => getFundList(session.credential, { keyword, page, pageSize: 20 }, signal),
        enabled: active && keyword.length > 0,
    })
}

/** 选择器只查询当前账本的规则，切换基金复用同一份列表。 */
export function useAlertRules(session: LedgerSession) {
    return useQuery({
        queryKey: alertKey(session, 'rules'),
        queryFn: ({ signal }) => getAlertRules(session.credential, signal),
    })
}

/** 页面打开期间定期核对已存行情及过期状态，不触发上游采集。 */
export function useAlertFund(session: LedgerSession, code: string) {
    return useQuery({
        queryKey: alertKey(session, code),
        queryFn: ({ signal }) => getAlertFund(session.credential, code, signal),
        refetchInterval: 30_000,
        refetchOnWindowFocus: true,
    })
}

/** 刷新只更新对应基金，防止较早发起的摘要读取覆盖新报价。 */
export function useRefreshAlertFund(session: LedgerSession, code: string) {
    const client = useQueryClient()
    return useMutation({
        scope: { id: 'alerts-' + session.id + '-' + code },
        mutationFn: () => refreshAlertFund(session.credential, code),
        onError: error => handleAccessError(error, session.id),
        onSuccess: async ({ summary }) => {
            const queryKey = alertKey(session, code)
            await client.cancelQueries({ queryKey })
            if (useSession.getState().session?.id !== session.id) return
            client.setQueryData(queryKey, summary)
            await client.invalidateQueries({ queryKey: alertKey(session, 'rules') })
        },
    })
}

/** 写入成功后刷新当前基金和全账本规则索引；失败交由发起操作的弹窗保留草稿。 */
export function useAlertActions(session: LedgerSession, code: string) {
    const client = useQueryClient()
    const mutation = useMutation({
        scope: { id: 'alerts-' + session.id + '-' + code },
        mutationFn: async (write: () => Promise<unknown>) => { await write() },
        onError: error => handleAccessError(error, session.id),
        onSuccess: async () => {
            await Promise.all([code, 'rules'].map((target) => client.invalidateQueries({ queryKey: alertKey(session, target) })))
        },
    })

    return {
        pending: mutation.isPending,
        create: (input: CreateAlertRuleRequest) => mutation.mutateAsync(() => createAlertRule(session.credential, input)),
        update: (id: string, patch: UpdateAlertRuleRequest) => mutation.mutateAsync(() => updateAlertRule(session.credential, id, patch)),
        remove: (id: string) => mutation.mutateAsync(() => deleteAlertRule(session.credential, id)),
    }
}
