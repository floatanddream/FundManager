import { requestJson } from '@/api/client'

export function lookupFundName(token: string, code: string, signal?: AbortSignal) {
    return requestJson<{ fundName: string }>(`/api/funds/${encodeURIComponent(code)}/name`, token, { signal }, false)
}
