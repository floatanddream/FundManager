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

/** 记住进入详情前的页面，避免持仓和基金详情相互跳转时堆叠相同页面。 */
export function openFundDetail(fundCode: string) {
    const fromPosition = window.location.hash.startsWith('#/position/')
    if (fromPosition && window.history.state?.originPage === 'fundDetail') return window.history.back()
    if (!fromPosition) {
        window.history.replaceState({ ...window.history.state, listScroll: window.scrollY }, '')
    }
    navigate({ page: 'fundDetail', fundCode })
    window.history.replaceState({ originPage: fromPosition ? 'position' : 'funds' }, '')
    window.scrollTo(0, 0)
}

/** 从持仓进入基金详情后可直接返回原持仓。 */
export function openHeldFund(fundCode: string) {
    if (window.history.state?.originPage === 'position') return window.history.back()
    navigate({ page: 'position', fundCode })
    window.history.replaceState({ originPage: 'fundDetail' }, '')
    window.scrollTo(0, 0)
}

/** 开始一次只包含当前主题的查询，原列表仍保留在浏览历史中。 */
export function openFundTag(kind: 'industries' | 'concepts', tagCode: string) {
    window.location.hash = '/funds' + fundQueryString({ [kind]: [tagCode] })
    window.scrollTo(0, 0)
}
