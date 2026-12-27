import type { LedgerCredential } from '@/stores/session'
import type {
    FundDetailResponse, FundFiltersResponse, FundListQuery, FundListResponse, FundNameResponse, FundReturnsResponse,
} from '@fundmanager/contracts'
import { fundQueryString } from '@/lib/fund-search'
import { requestJson } from '@/api/client'

/** 按基金代码请求名称。后端可能从目录或当前账本记录中匹配。 */
export function lookupFundName(credential: LedgerCredential, code: string, signal?: AbortSignal) {
    return requestJson<FundNameResponse>(`/api/funds/${encodeURIComponent(code)}/name`, credential, { signal }, false)
}

/** 返回当前账本视角的市场分页，查询变化时允许取消旧请求。 */
export function getFundList(credential: LedgerCredential, query: FundListQuery, signal: AbortSignal) {
    return requestJson<FundListResponse>('/api/funds' + fundQueryString(query), credential, { signal })
}

/** 读取本地目录可选的类型、行业与概念。 */
export function getFundFilters(credential: LedgerCredential, signal: AbortSignal) {
    return requestJson<FundFiltersResponse>('/api/funds/filters', credential, { signal })
}

/** 不要求持有，返回当前账本可见的持有信息与公共档案。 */
export function getFundDetail(credential: LedgerCredential, code: string, signal: AbortSignal) {
    return requestJson<FundDetailResponse>(`/api/funds/${encodeURIComponent(code)}`, credential, { signal })
}

/** 一次获取全部阶段收益，涨跌幅以百分点为单位。 */
export function getFundReturns(credential: LedgerCredential, code: string, signal: AbortSignal) {
    return requestJson<FundReturnsResponse>(`/api/funds/${encodeURIComponent(code)}/returns`, credential, { signal })
}
