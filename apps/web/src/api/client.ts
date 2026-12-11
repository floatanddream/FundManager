export type ApiFailure = Error & { status?: number }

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
                    const payload = await response.json() as { msg?: string }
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

            const payload = await response.json() as { code: string; data: T; msg: string }
            if (payload.code !== '0' || !('data' in payload)) {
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
