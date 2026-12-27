import type { LedgerCredential } from '@/stores/session'
import type { ApiErrorResponse, ApiResponse } from '@fundmanager/contracts'

export type ApiFailure = Error & {
    status?: number;    //网络错误没有 HTTP 状态(非必填)

    errorCode?: string;    //区分会话失效和输入错误(非必填)

    sessionSignal?: AbortSignal;    //识别旧账号延迟返回的错误(非必填)
}

/** 普通接口和事件流统一选择令牌或同源 Cookie，切换账号后中止旧请求。 */
export function accessOptions(credential: LedgerCredential | null, signal?: AbortSignal | null): RequestInit {
    if (typeof credential === 'string') {
        return { headers: { Authorization: `Bearer ${credential}` }, credentials: 'omit', signal }
    }
    return {
        credentials: 'same-origin',
        signal: credential && signal ? AbortSignal.any([credential, signal]) : credential ?? signal,
    }
}

/** 非 JSON 错误保留状态码，认证错误还需保留后端的具体原因。 */
export async function responseFailure(response: Response, credential: LedgerCredential | null) {
    const body: Partial<ApiErrorResponse> | null = await response.json().catch(() => null)
    const error = new Error(body?.msg || `请求失败（${response.status}）`) as ApiFailure
    error.status = response.status
    error.errorCode = body?.errorCode ?? undefined
    if (credential && typeof credential !== 'string') error.sessionSignal = credential
    return error
}

/**
 * 解析统一 API 响应并保留 HTTP 错误状态，读写操作可分别设置重试。
 *
 * @param path 相对于当前站点的 API 路径
 * @param credential 旧令牌或账号连接信号，公开接口与会话恢复传 null
 * @param options 可传请求内容、标头和取消信号
 * @param retry 是否重试网络错误和服务端错误
 */
export async function requestJson<T>(
    path: string,
    credential: LedgerCredential | null,
    options: RequestInit = {},
    retry = true,
): Promise<T> {
    const attempts = retry && (!options.method || options.method === 'GET') ? 3 : 1
    const access = accessOptions(credential, options.signal)
    let lastFailure: ApiFailure | undefined

    for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
            access.signal?.throwIfAborted()
            const headers = new Headers(options.headers)
            new Headers(access.headers).forEach((value, key) => headers.set(key, value))
            headers.set('Accept', 'application/json')
            if (options.body) {
                headers.set('Content-Type', 'application/json')
            }
            const response = await fetch(path, {
                ...options,
                ...access,
                headers,
            })

            if (!response.ok) {
                const error = await responseFailure(response, credential)
                if (response.status >= 500 && attempt < attempts - 1) {
                    lastFailure = error
                    await new Promise((resolve) => window.setTimeout(resolve, 250 * 2 ** attempt))
                    continue
                }
                throw error
            }

            const payload = await response.json() as ApiResponse<T>
            if (payload.code !== response.status || !('data' in payload) || payload.errorCode !== null) {
                const error = new Error(payload.msg || '接口响应格式异常') as ApiFailure
                error.status = response.status
                throw error
            }
            return payload.data
        } catch (error) {
            const failure = error as ApiFailure
            if (failure.name === 'AbortError') {
                throw failure
            }
            if (failure.status !== undefined) {
                throw failure
            }
            lastFailure = failure
            if (attempt < attempts - 1) {
                await new Promise((resolve) => window.setTimeout(resolve, 250 * 2 ** attempt))
            }
        }
    }

    throw lastFailure ?? new Error('网络暂时不可用，请稍后重试')
}
