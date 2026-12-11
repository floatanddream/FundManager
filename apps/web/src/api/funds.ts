import { requestJson } from '@/api/client'

/** 按基金代码请求名称。后端可能从目录或当前账本记录中匹配。 */
export function lookupFundName(token: string, code: string, signal?: AbortSignal) {
    return requestJson<{ fundName: string }>(`/api/funds/${encodeURIComponent(code)}/name`, token, { signal }, false)
}
