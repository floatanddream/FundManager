import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { CreateTradeRequest, TradeResponse } from '@fundmanager/contracts'
import { editTrade, getReconciliation, getTradeRevisions, voidTrade } from '@/api/reconciliation'
import { useSession } from '@/stores/session'

/** 打开对账时获取完整流水，页面筛选不改变核算范围。 */
export function useReconciliation(fundCode: string, enabled: boolean) {
    const session = useSession((state) => state.session)
    return useQuery({
        queryKey: ['ledger', session?.id, 'reconciliation', fundCode],
        queryFn: ({ signal }) => getReconciliation(session!.credential, fundCode, signal),
        enabled: enabled && !!session,
    })
}

/** 仅在打开历史窗口时加载目标交易的修正记录。 */
export function useTradeRevisions(id: string, enabled: boolean) {
    const session = useSession((state) => state.session)
    return useQuery({
        queryKey: ['ledger', session?.id, 'revisions', id],
        queryFn: ({ signal }) => getTradeRevisions(session!.credential, id, signal),
        enabled: enabled && !!session,
    })
}

/** 传入 null 表示作废，使用打开编辑时的交易版本防止覆盖其他修改。 */
export function useReviseTrade() {
    const session = useSession((state) => state.session)
    const client = useQueryClient()
    return useMutation({
        mutationFn: ({ trade, input }: { trade: TradeResponse; input: CreateTradeRequest | null }) => {
            if (!session) throw new Error('请先连接账本')
            const version = trade.version ?? 0
            return input
                ? editTrade(session.credential, trade.id, { ...input, version })
                : voidTrade(session.credential, trade.id, { version })
        },
        onSuccess: () => client.invalidateQueries({ queryKey: ['ledger', session?.id] }),
    })
}
