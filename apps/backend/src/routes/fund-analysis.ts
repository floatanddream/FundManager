import type {
    FundComparisonQuery, FundComparisonResponse, FundDrawdownResponse, FundPerformanceQuery
} from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { checkHistoryAccess, fundParams, type FundHistoryRequest } from '../funds/history-schema.js'
import { calculateDrawdown, compareReturns, selectAnalysisDays } from '../funds/analysis.js'
import { indices } from '../funds/indices.js'
import { readNavHistory } from '../funds/public-nav.js'
import { getBeijingDate } from '../funds/trading-calendar.js'
import { getRangeStart, resolveTrendRange } from '../ledger/profit-trend.js'
import { responseSchema, sendFailure, success } from '../response.js'

type AnalysisRequest = FundHistoryRequest & { Querystring: FundPerformanceQuery }
type ComparisonRequest = FundHistoryRequest & { Querystring: FundComparisonQuery }

const rangeFields = {
    period: { type: 'string', enum: ['1w', '1m', '3m', '6m', '1y', '3y', 'all', 'custom'], default: '1y' },
    interval: { type: 'string', enum: ['day', 'week', 'month', 'year'], default: 'day' },
    startDate: { type: 'string', format: 'date' },
    endDate: { type: 'string', format: 'date' }
}
const text = { type: 'string' }
const number = { type: 'number' }
const optionalDate = { type: ['string', 'null'] }
const days = { type: ['integer', 'null'] }
const common = { fundCode: text, status: text }
const summary = {
    maximum: number, current: number, peakDate: optionalDate, troughDate: optionalDate,
    recoveryDate: optionalDate, declineDays: days, recoveryDays: days
}

function row(properties: Record<string, object>) {
    return { type: 'object', properties, required: Object.keys(properties) }
}

const analysis: FastifyPluginAsync = async (app) => {
    app.get<ComparisonRequest>('/api/funds/:fundCode/comparison', {
        preHandler: checkHistoryAccess,
        schema: {
            params: fundParams,
            querystring: {
                type: 'object', required: ['indexCode'],
                properties: { ...rangeFields, indexCode: { type: 'string', enum: indices.map(({ code }) => code) } }
            },
            response: { 200: responseSchema(row({
                ...common, indexCode: text,
                points: { type: 'array', items: row({ date: text, fundReturn: number, indexReturn: number, excess: number }) }
            })) }
        }
    }, getComparison)

    app.get<AnalysisRequest>('/api/funds/:fundCode/drawdown', {
        preHandler: checkHistoryAccess,
        schema: {
            params: fundParams,
            querystring: { type: 'object', properties: rangeFields },
            response: { 200: responseSchema(row({
                ...common, summary: { anyOf: [row(summary), { type: 'null' }] },
                points: { type: 'array', items: row({ date: text, drawdown: number }) }
            })) }
        }
    }, getDrawdown)
}

async function loadDays(request: FastifyRequest<AnalysisRequest>) {
    const { fundCode } = request.params
    const { period } = request.query
    const range = resolveTrendRange(request.query, getBeijingDate())
    if (!range) return null
    if (request.server.catalogStore!.getFund(fundCode)?.fundType?.includes('货币')) return 'unsupported'
    const { source, history } = await readNavHistory(request, fundCode)
    if (source !== 'collector') return 'unavailable'
    const last = history.findLast(({ date }) => date <= range.end)
    if (!last) return 'empty'
    const start = period === 'custom' ? range.start : getRangeStart(period, last.date)
    return selectAnalysisDays(history, start, range.end)
}

const descriptions = {
    ready: '已完成计算', stale: '使用已保存的参考指数行情', incomplete: '区间内缺少日增长率',
    empty: '所选区间缺少足够的有效日期', unsupported: '货币基金暂不支持此分析', unavailable: '暂时无法取得完整行情'
}

/**
 * 对比指定基金与参考指数的同期累计收益，超额收益以百分点表示。
 * @param request 基金、参考指数代码和查询区间及取点周期
 * @param reply 日期无效时返回 400
 * @returns 含共同起点的两组收益及差值，数据不足时返回状态
 * @remarks 需要账本认证，按需更新公共指数行情，不读取个人交易。
 */
async function getComparison(request: FastifyRequest<ComparisonRequest>, reply: FastifyReply) {
    const { fundCode } = request.params
    const { indexCode, interval } = request.query
    const rows = await loadDays(request)
    if (!rows) return sendFailure(reply, 400, 'INVALID_REQUEST', '请选择有效的起止日期，结束日期不能晚于今天')
    const data: FundComparisonResponse = { fundCode, indexCode, status: 'empty', points: [] }
    if (typeof rows === 'string') data.status = rows
    else if (rows.length > 1) {
        const index = await request.server.fundHistory!.getIndexHistory(indexCode)
        if (index.status === 'unavailable') data.status = 'unavailable'
        else {
            const result = compareReturns(rows, index.points, interval)
            data.points = result.points
            data.status = result.status === 'ready' ? index.status : result.status
        }
    }
    return success(data, `基金 ${fundCode} 与参考指数 ${indexCode} 收益对比：${descriptions[data.status]}`)
}

/**
 * 根据日增长率计算区间最大回撤和恢复前高所用的自然日数。
 * @param request 基金代码、时间范围及绘图周期
 * @param reply 日期无效时返回 400
 * @returns 回撤序列和最深回撤的关键日期，数据不足时摘要为空
 * @remarks 需要账本认证，计算仅依赖公开净值数据。
 */
async function getDrawdown(request: FastifyRequest<AnalysisRequest>, reply: FastifyReply) {
    const { fundCode } = request.params
    const rows = await loadDays(request)
    if (!rows) return sendFailure(reply, 400, 'INVALID_REQUEST', '请选择有效的起止日期，结束日期不能晚于今天')
    const data: FundDrawdownResponse = typeof rows === 'string'
        ? { fundCode, status: rows, points: [], summary: null }
        : { fundCode, ...calculateDrawdown(rows, request.query.interval) }
    return success(data, `基金 ${fundCode} 回撤分析：${descriptions[data.status]}`)
}

export default analysis
