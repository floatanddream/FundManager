import type { CatalogFund, EtfListing, FundTag, MarketQuote } from './catalog-types.js'
import { getBeijingDate, isCalendarDate } from './trading-calendar.js'

const fundCodePattern = /^\d{6}$/
const tagCodePattern = /^BK\d{6}$/
const pageSize = 500

class CollectorError extends Error {
    constructor(message: string, readonly retryable = false) {
        super(message)
        this.name = 'MarketCollectorError'
    }
}

async function request(baseUrl: string, path: string, signal: AbortSignal): Promise<Record<string, unknown>> {
    const url = new URL('/v1/market/' + path, baseUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new CollectorError('市场采集地址协议无效')

    const timeout = AbortSignal.timeout(60_000)
    let body: unknown
    try {
        const response = await fetch(url, { redirect: 'error', signal: AbortSignal.any([signal, timeout]) })
        if (!response.ok) {
            const status = response.status
            await response.body?.cancel()
            throw new CollectorError(`市场采集请求 ${path} 返回 HTTP ${status}`, status === 408 || status === 429 || status >= 500)
        }
        body = await response.json()
    } catch (error) {
        signal.throwIfAborted()
        if (error instanceof CollectorError) throw error
        if (error instanceof SyntaxError) throw new CollectorError(`市场采集响应 ${path} 不是有效的 JSON`)
        throw new CollectorError(`市场采集请求 ${path}${timeout.aborted ? '超时' : '连接失败'}`, true)
    }
    if (!isRecord(body)) throw new CollectorError(`市场采集响应 ${path} 格式无效`)
    return body
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0
}

function isNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value)
}

// 先校验整个来源，再交给存储层分批写入，避免格式变化时只覆盖目录的一部分。
async function collectItems<T extends CatalogFund | FundTag | MarketQuote | EtfListing>(
    baseUrl: string, path: string, signal: AbortSignal, parse: (row: Record<string, unknown>) => T | undefined
): Promise<T[]> {
    const { items } = await request(baseUrl, path, signal)
    if (!Array.isArray(items) || !items.length) throw new CollectorError(`市场采集结果 ${path} 缺少有效记录`)
    const seen = new Set<string>()
    return items.map((row, index) => {
        const item = isRecord(row) ? parse(row) : undefined
        if (!item) throw new CollectorError(`市场采集结果 ${path} 第 ${index + 1} 条记录无效`)
        const key = 'tagCode' in item ? item.tagCode : item.fundCode
        if (seen.has(key)) throw new CollectorError(`市场采集结果 ${path} 出现重复代码 ${key}`)
        seen.add(key)
        return item
    })
}

/** 两市名单必须同时有效，避免单个交易所缺失时移除已知 ETF。 */
export async function collectEtfs(baseUrl: string, signal: AbortSignal): Promise<EtfListing[]> {
    const items = await collectItems<EtfListing>(baseUrl, 'etfs', signal, ({ fundCode, market }) => {
        if (isText(fundCode) && fundCodePattern.test(fundCode) && (market === 'SH' || market === 'SZ')) {
            return { fundCode, market }
        }
    })
    if (!items.some((item) => item.market === 'SH') || !items.some((item) => item.market === 'SZ')) {
        throw new CollectorError('ETF 名单缺少交易所数据')
    }
    return items
}

/** 基金代码始终按字符串传递，缺失的类型与拼音保持为空。 */
export function collectFunds(baseUrl: string, signal: AbortSignal): Promise<CatalogFund[]> {
    return collectItems<CatalogFund>(baseUrl, 'funds', signal, (row) => {
        const { fundCode, fundName, fundType, pinyin, pinyinAbbr } = row
        if (!isText(fundCode) || !fundCodePattern.test(fundCode) || !isText(fundName)
            || !(fundType === null || isText(fundType)) || !(pinyin === null || isText(pinyin))
            || !(pinyinAbbr === null || isText(pinyinAbbr))) return undefined
        return { fundCode, fundName, fundType, pinyin, pinyinAbbr }
    })
}

/** 使用请求指定的来源判断同日优先级，拒绝未来日期和无效净值。 */
export function collectQuotes(baseUrl: string, source: MarketQuote['source'], signal: AbortSignal): Promise<MarketQuote[]> {
    const today = getBeijingDate()
    return collectItems<MarketQuote>(baseUrl, 'quotes/' + source, signal, (row) => {
        const { fundCode, navDate, nav, cumulativeNav, dailyChangePercent } = row
        if (!isText(fundCode) || !fundCodePattern.test(fundCode) || !isText(navDate) || !isCalendarDate(navDate)
            || navDate > today || !isNumber(nav) || nav <= 0
            || !(cumulativeNav === null || isNumber(cumulativeNav) && cumulativeNav > 0)
            || !(dailyChangePercent === null || isNumber(dailyChangePercent))) return undefined
        return { fundCode, navDate, nav, cumulativeNav, dailyChangePercent, source }
    })
}

/** 仅接收主题目录提供的行业和概念，不混入持仓穿透分类。 */
export function collectTags(baseUrl: string, signal: AbortSignal): Promise<FundTag[]> {
    return collectItems<FundTag>(baseUrl, 'tags', signal, (row) => {
        const { tagCode, tagName, category } = row
        if (!isText(tagCode) || !tagCodePattern.test(tagCode) || !isText(tagName)
            || (category !== 'industry' && category !== 'concept')) return undefined
        return { tagCode, tagName, category }
    })
}

/** 按单个标签完整翻页。总数变化、缺页或跨页重复时，保留上次成功的关联。 */
export async function collectTagFunds(baseUrl: string, tagCode: string, signal: AbortSignal): Promise<string[]> {
    if (!tagCodePattern.test(tagCode)) throw new CollectorError('主题代码无效')
    const codes = new Set<string>()
    let total: number | undefined
    for (let page = 1; total === undefined || codes.size < total; page++) {
        const path = `tags/${tagCode}/funds?page=${page}&pageSize=${pageSize}`
        const body = await request(baseUrl, path, signal)
        if (body.tagCode !== tagCode || body.page !== page || body.pageSize !== pageSize
            || !isNumber(body.total) || !Number.isSafeInteger(body.total) || body.total < 0 || !Array.isArray(body.fundCodes)) {
            throw new CollectorError(`主题 ${tagCode} 第 ${page} 页内容无效`)
        }
        total ??= body.total
        if (total !== body.total || body.fundCodes.length !== Math.min(total - codes.size, pageSize)) {
            throw new CollectorError(`主题 ${tagCode} 第 ${page} 页数量不一致`, true)
        }
        for (const code of body.fundCodes) {
            if (!isText(code) || !fundCodePattern.test(code)) throw new CollectorError(`主题 ${tagCode} 包含无效基金代码`)
            if (codes.has(code)) throw new CollectorError(`主题 ${tagCode} 翻页时重复出现基金 ${code}`, true)
            codes.add(code)
        }
    }
    return [...codes]
}
