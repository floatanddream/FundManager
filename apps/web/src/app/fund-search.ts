import type { FundListQuery } from '@fundmanager/contracts'
import { navigate, useRouteHash } from '@/app/routes'
import { fundQueryString, parseFundSearch } from '@/lib/fund-search'

// 使用当前地址合并连续修改，避免延迟搜索覆盖刚选择的筛选项。
function updateQuery(patch: Partial<FundListQuery>) {
    const hash = window.location.hash
    if (hash.split('?')[0] !== '#/funds') return
    const query = { ...parseFundSearch(hash), ...patch, page: patch.page ?? 1 }
    const next = '#/funds' + fundQueryString(query)
    if (next !== hash) window.location.replace(next)
}

/** 筛选和排序回到第一页，替换当前历史项以便从详情一次返回原列表。 */
export function useFundSearch() {
    return [parseFundSearch(useRouteHash()), updateQuery] as const
}

/** 仅标记从基金查询进入的持仓详情，其他详情仍返回我的资产。 */
export function openHeldFund(fundCode: string) {
    navigate({ page: 'position', fundCode })
    window.history.replaceState({ fromFunds: true }, '')
}
