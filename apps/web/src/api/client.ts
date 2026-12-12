import type { ApiErrorResponse, ApiResponse } from '@fundmanager/contracts'

export type ApiFailure = Error & { status?: number }

/**
 * 解析统一 API 响应并保留 HTTP 错误状态，读写操作可分别设置重试。
 *
 * @param path 相对于当前站点的 API 路径
 * @param token 当前账本访问令牌
 * @param options 可传请求内容、标头和取消信号
 * @param retry 是否重试网络错误和服务端错误
 */
export async function requestJson<T>(
    path: string,
    token: string,
    options: RequestInit = {},
    retry = true,
): Promise<T> {
    const attempts = retry ? 3 : 1
    let lastFailure: ApiFailure | undefined

    for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
            const headers = new Headers(options.headers)
            headers.set('Accept', 'application/json')
            headers.set('Authorization', `Bearer ${token}`)
            if (options.body) {
                headers.set('Content-Type', 'application/json')
            }
            const response = await fetch(path, {
                ...options,
                headers,
            })

            if (!response.ok) {
                let message = `请求失败（${response.status}）`
                try {
                    const payload = await response.json() as Partial<Pick<ApiErrorResponse, 'msg'>>
                    message = payload.msg ?? message
                } catch {
                    // 非 JSON 响应保留状态码提示。
                }
                const error = new Error(message) as ApiFailure
                error.status = response.status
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
