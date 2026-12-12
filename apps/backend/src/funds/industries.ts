import type { IndustryReport } from '@fundmanager/contracts'
import { getBeijingDate } from './trading-calendar.js'

/**
 * 从采集服务读取并校验基金最新披露的行业配置。
 *
 * @param baseUrl 基金采集服务地址
 * @param fundCode 六位基金代码
 * @param signal 可选的服务关闭或请求取消信号
 * @returns 行业披露报告，无可用报告时返回 null
 */
export async function fetchIndustryReport(
    baseUrl: string, fundCode: string, signal?: AbortSignal
): Promise<IndustryReport | null> {
    if (!/^\d{6}$/.test(fundCode)) throw new Error('基金代码格式无效')
    const url = new URL(`/v1/funds/${encodeURIComponent(fundCode)}/industries`, baseUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('采集服务地址必须使用 HTTP 或 HTTPS')

    const timeout = AbortSignal.timeout(15_000)
    const response = await fetch(url, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        redirect: 'error'
    })
    if (!response.ok) throw new Error(`行业配置请求失败，HTTP ${response.status}`)
    const payload: unknown = await response.json()
    if (!isRecord(payload) || !Array.isArray(payload.industries)) {
        throw new Error('行业配置响应缺少 industries 列表')
    }
    if (payload.reportDate === null && payload.industries.length === 0) return null
    if (typeof payload.reportDate !== 'string' || !isReportDate(payload.reportDate)
        || payload.reportDate > getBeijingDate()) {
        throw new Error('行业配置报告日期无效')
    }
    if (payload.industries.length === 0) return null

    const names = new Set<string>()
    let totalWeight = 0
    const industries = payload.industries.map((value): IndustryReport['industries'][number] => {
        if (!isRecord(value) || typeof value.name !== 'string' || !value.name.trim()
            || typeof value.weight !== 'number' || !Number.isFinite(value.weight) || value.weight <= 0
            || value.weight > 100 || names.has(value.name.trim())) {
            throw new Error('行业配置包含重复行业或无效占比')
        }
        const name = value.name.trim()
        names.add(name)
        totalWeight += value.weight
        return { name, weight: value.weight }
    })
    if (totalWeight > 100 + 1e-8) throw new Error('行业配置占比合计超过基金净值')

    return { fundCode, reportDate: payload.reportDate, industries }
}

// 确认采集服务返回普通对象。
function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// 按日历校验报告日期。
function isReportDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const date = new Date(`${value}T00:00:00.000Z`)
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}
