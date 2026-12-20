import { isCalendarDate } from './trading-calendar.js'

export const indices = [
    { code: '000300', name: '沪深300' },
    { code: '000905', name: '中证500' },
    { code: '000852', name: '中证1000' },
    { code: '000001', name: '上证指数' },
    { code: '399006', name: '创业板指' },
    { code: '000688', name: '科创50' },
    { code: 'H11009', name: '中证综合债' }
]

export interface IndexPoint {
    date: string    //指数交易日(必填)

    close: number    //当日收盘点位(必填)
}

/** 仅接受白名单指数正数收盘点位，增量请求包含已保存的最后一个交易日。 */
export async function fetchIndexHistory(base: string, code: string, start: string | undefined, end: string, signal: AbortSignal) {
    if (!indices.some((item) => item.code === code)) throw new Error('不支持该参考指数')
    const url = new URL(`/v1/indices/${code}`, base)
    if (start) url.searchParams.set('start', start)
    url.searchParams.set('end', end)
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]), redirect: 'error' })
    if (!response.ok) throw new Error(`指数采集服务返回 HTTP ${response.status}`)
    const payload: unknown = await response.json()
    if (!isRecord(payload) || payload.code !== code || !Array.isArray(payload.points)) throw new Error('指数行情响应格式无效')
    const points: IndexPoint[] = []
    let previous = ''
    for (const item of payload.points) {
        if (!isRecord(item) || typeof item.date !== 'string' || !isCalendarDate(item.date)
            || item.date > end || (start && item.date < start)
            || typeof item.close !== 'number' || !Number.isFinite(item.close) || item.close <= 0 || item.date <= previous) {
            throw new Error('指数行情日期或收盘点位无效')
        }
        points.push({ date: item.date, close: item.close })
        previous = item.date
    }
    if (!points.length) throw new Error('指数采集服务未返回行情')
    return points
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}
