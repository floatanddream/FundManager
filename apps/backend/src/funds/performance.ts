import type { FundNavPoint } from '@fundmanager/contracts'

interface CachedPerformance {
    expiresAt: number;    //缓存失效时间戳(必填)

    points: FundNavPoint[];    //按日期升序排列的公开净值(必填)
}

const cache = new Map<string, CachedPerformance>()
const inFlight = new Map<string, Promise<FundNavPoint[]>>()
const cacheDurationMs = 5 * 60 * 1000
const maximumCachedFunds = 128

/**
 * 从采集服务读取并校验基金完整历史净值，同一基金短时缓存并合并并发请求。
 *
 * @param baseUrl 基金采集服务地址
 * @param fundCode 六位基金代码
 * @returns 按日期升序排列的完整净值历史
 */
export async function fetchFundPerformance(baseUrl: string, fundCode: string): Promise<FundNavPoint[]> {
    removeExpiredEntries()
    const cached = cache.get(fundCode)
    if (cached && cached.expiresAt > Date.now()) return cached.points

    const pending = inFlight.get(fundCode)
    if (pending) return pending

    const request = requestFundPerformance(baseUrl, fundCode).then((points) => {
        while (cache.size >= maximumCachedFunds) {
            const oldestFundCode = cache.keys().next().value
            if (oldestFundCode === undefined) break
            cache.delete(oldestFundCode)
        }
        cache.set(fundCode, { expiresAt: Date.now() + cacheDurationMs, points })
        return points
    }).finally(() => inFlight.delete(fundCode))
    inFlight.set(fundCode, request)
    return request
}

/**
 * 按本地净值生成基金历史走势点；本地数据没有平台日增长率，不能据此推算区间涨跌幅。
 *
 * @param rows 按日期升序的本地确认净值
 * @returns 缺少累计净值和平台日增长率的历史点
 */
export function toLocalFundPerformance(rows: Array<{ navDate: string; nav: number }>): FundNavPoint[] {
    return rows.map(({ navDate, nav }) => ({ date: navDate, nav, cumulativeNav: null, changePercent: null }))
}

/**
 * 根据连续有效的平台日增长率计算区间涨跌幅。
 *
 * @param points 查询区间内按日期升序的完整净值点
 * @returns 复合后的百分比；任一平台日增长率缺失时返回空值
 */
export function calculateFundPerformanceChange(points: FundNavPoint[]): number | null {
    if (points.length === 0) return null
    let ratio = 1
    for (const point of points) {
        if (point.changePercent === null) return null
        ratio *= 1 + point.changePercent / 100
    }
    return Math.round((ratio - 1) * 10000) / 100
}

// 调用采集器的完整历史接口，并拒绝乱序、日期重复或数值无效的响应。
async function requestFundPerformance(baseUrl: string, fundCode: string): Promise<FundNavPoint[]> {
    const url = new URL(`/v1/funds/${encodeURIComponent(fundCode)}/performance`, baseUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('采集服务地址必须使用 HTTP 或 HTTPS')

    const response = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'error' })
    if (!response.ok) throw new Error(`采集服务请求失败，HTTP ${response.status}`)
    const body: unknown = await response.json()
    if (!isRecord(body) || !Array.isArray(body.points)) throw new Error('采集服务响应缺少历史净值列表')
    if (body.points.length === 0) throw new Error('采集服务未返回基金历史净值')

    let previousDate = ''
    return body.points.map((value): FundNavPoint => {
        if (!isRecord(value) || typeof value.date !== 'string' || !isNavDate(value.date) || value.date <= previousDate
            || typeof value.nav !== 'number' || !Number.isFinite(value.nav) || value.nav <= 0
            || !isNullableNumber(value.cumulativeNav) || !isNullableNumber(value.changePercent)) {
            throw new Error('采集服务返回的基金历史净值格式无效')
        }
        previousDate = value.date
        return {
            date: value.date,
            nav: value.nav,
            cumulativeNav: value.cumulativeNav,
            changePercent: value.changePercent
        }
    })
}

// 清理到期缓存，避免请求过的基金代码长期占用内存。
function removeExpiredEntries(): void {
    const now = Date.now()
    for (const [fundCode, entry] of cache) {
        if (entry.expiresAt <= now) cache.delete(fundCode)
    }
}

// 确认采集服务的值为普通对象。
function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// 允许 JSON null 或有限数值，拒绝缺失字段和 NaN、无穷值。
function isNullableNumber(value: unknown): value is number | null {
    return value === null || (typeof value === 'number' && Number.isFinite(value))
}

// 按日历校验净值日期，避免不存在的日期被 JavaScript 自动顺延。
function isNavDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const date = new Date(`${value}T00:00:00.000Z`)
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}
