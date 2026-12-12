export interface CollectedFundNav {
    fundCode: string;    //基金代码(必填)

    navDate: string;    //确认净值日期(必填)

    nav: number;    //确认单位净值(必填)
}

/** 采集请求错误，网络和服务端错误可在当前批次内有限重试。 */
export class ConfirmedNavRequestError extends Error {
    readonly retryable: boolean

    /** 创建带重试判定的采集错误。 */
    constructor(message: string, retryable: boolean, options?: ErrorOptions) {
        super(message, options)
        this.name = 'ConfirmedNavRequestError'
        this.retryable = retryable
    }
}

/**
 * 仅接受采集器返回的同一基金的确认净值，并区分无数据和请求失败。
 *
 * @param baseUrl 采集服务的 HTTP 或 HTTPS 地址
 * @param fundCode 基金代码
 * @param signal 可选的取消信号，始终保留采集超时
 * @returns 校验后的确认净值，采集器暂无数据时返回 null
 */
export async function fetchConfirmedNav(baseUrl: string, fundCode: string, signal?: AbortSignal): Promise<CollectedFundNav | null> {
    const url = new URL(`/v1/funds/${encodeURIComponent(fundCode)}/confirmed-nav`, baseUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error('采集服务地址必须使用 HTTP 或 HTTPS')
    }

    let response: Response
    try {
        const timeoutSignal = AbortSignal.timeout(20_000)
        const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal
        response = await fetch(url, { signal: requestSignal, redirect: 'error' })
    } catch (error) {
        if (signal?.aborted) {
            throw error
        }
        throw new ConfirmedNavRequestError('采集服务网络请求失败', true, { cause: error })
    }
    if (!response.ok) {
        throw new ConfirmedNavRequestError(`采集服务请求失败，HTTP ${response.status}`, response.status >= 500)
    }

    const data: unknown = await response.json()
    if (typeof data !== 'object' || data === null || !('quote' in data)) {
        throw new Error('采集服务响应缺少净值字段')
    }
    if (data.quote === null) {
        return null
    }
    if (typeof data.quote !== 'object' || !data.quote) {
        throw new Error('采集服务返回的净值格式无效')
    }

    const quote = data.quote as Partial<CollectedFundNav>
    if (quote.fundCode !== fundCode || typeof quote.nav !== 'number' || !Number.isFinite(quote.nav) || quote.nav <= 0
        || typeof quote.navDate !== 'string' || !isNavDate(quote.navDate)) {
        throw new Error('采集服务返回的基金代码、日期或净值无效')
    }

    return { fundCode, navDate: quote.navDate, nav: quote.nav }
}

/**
 * 判断确认净值请求错误是否适合在当前批次内重试。
 *
 * @param error 待检查错误
 * @returns 网络错误或 HTTP 5xx 返回 true
 */
export function isRetryableConfirmedNavError(error: unknown): boolean {
    return error instanceof ConfirmedNavRequestError && error.retryable
}

// 按日历验证日期，避免 JavaScript 将不存在的日期顺延。
function isNavDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false
    }

    const date = new Date(`${value}T00:00:00.000Z`)
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}
