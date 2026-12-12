const tradingDaysCache = new Map<string, { dates: ReadonlySet<string>; expiresAt: number }>()
const tradingDaysLifetime = 6 * 60 * 60 * 1000

/**
 * 返回指定时刻在北京时间中的日期和时分。
 *
 * @param value 需要转换的时刻，默认使用当前时刻
 * @returns 北京日期、小时和分钟
 */
export function getBeijingDateTime(value: Date = new Date()): { date: string; hour: number; minute: number } {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
    }).formatToParts(value)
    const fields = new Map(parts.map((part) => [part.type, part.value]))
    return {
        date: `${fields.get('year')}-${fields.get('month')}-${fields.get('day')}`,
        hour: Number(fields.get('hour')),
        minute: Number(fields.get('minute'))
    }
}

/**
 * 返回指定时刻在北京时间中的日历日期。
 *
 * @param value 需要转换的时刻，默认使用当前时刻
 * @returns YYYY-MM-DD 格式的北京时间日期
 */
export function getBeijingDate(value: Date = new Date()): string {
    return getBeijingDateTime(value).date
}

/**
 * 查询给定日期是否为 A 股交易日。
 *
 * @param collectorUrl 基金采集服务地址
 * @param date 需要查询的 YYYY-MM-DD 日期
 * @param signal 可选的取消信号
 * @returns 交易日返回 true，非交易日返回 false，日历不可用或响应无效返回 null
 */
export async function isTradingDay(collectorUrl: string, date: string, signal?: AbortSignal): Promise<boolean | null> {
    const dates = await fetchTradingDays(collectorUrl, date, date, signal)
    return dates === null ? null : dates.has(date)
}

/**
 * 读取并缓存指定范围内的 A 股交易日。
 *
 * @param collectorUrl 基金采集服务地址
 * @param start 范围开始日期，包含
 * @param end 范围结束日期，包含
 * @param signal 可选的取消信号
 * @returns 日期集合；服务不可用或响应无效时返回 null
 */
export async function fetchTradingDays(
    collectorUrl: string,
    start: string,
    end: string,
    signal?: AbortSignal
): Promise<ReadonlySet<string> | null> {
    const key = `${collectorUrl}|${start}|${end}`
    const cached = tradingDaysCache.get(key)
    if (cached && cached.expiresAt > Date.now()) {
        return cached.dates
    }

    try {
        const url = new URL('/v1/market/trading-days', collectorUrl)
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
            return null
        }
        url.searchParams.set('start', start)
        url.searchParams.set('end', end)
        const timeout = AbortSignal.timeout(10_000)
        const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
        const response = await fetch(url, { signal: requestSignal, redirect: 'error' })
        if (!response.ok) {
            return null
        }
        const body: unknown = await response.json()
        if (!isTradingDaysResponse(body, start, end)) {
            return null
        }

        const dates = new Set(body.dates)
        tradingDaysCache.set(key, { dates, expiresAt: Date.now() + tradingDaysLifetime })
        return dates
    } catch {
        return null
    }
}

// 只接受真实有效的 ISO 日历日期。
function isTradingDaysResponse(value: unknown, start: string, end: string): value is { dates: string[] } {
    if (typeof value !== 'object' || value === null || !('dates' in value) || !Array.isArray(value.dates)) {
        return false
    }
    return value.dates.every((date: unknown) => typeof date === 'string'
        && isCalendarDate(date) && date >= start && date <= end)
}

/** 按 UTC 日历验证，避免日期被本地时区或溢出日期修正。 */
export function isCalendarDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false
    }
    const parsed = new Date(`${value}T00:00:00.000Z`)
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}
