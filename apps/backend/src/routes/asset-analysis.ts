import type { AssetAnalysisQuery } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { historyTarget, knownTradingDay } from '../funds/nav-history.js'
import { getBeijingDate } from '../funds/trading-calendar.js'
import { calculateAssetAnalysis } from '../ledger/asset-analysis.js'
import { calculatePositions } from '../ledger/calculations.js'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import type { Quote } from '../ledger/types.js'
import { responseSchema, success } from '../response.js'

interface AnalysisRequest {
    Querystring: AssetAnalysisQuery;    //当前账本的分析区间(必填)
}

const periodSchema = { type: 'string', enum: ['1m', '3m', '1y'] }
const nullableString = { type: ['string', 'null'] }
const nullableNumber = { type: ['number', 'null'] }
const amount = { type: 'number' }
const flow = { openingValue: amount, closingValue: amount, buyAmount: amount, sellAmount: amount, cashDividend: amount }
const contribution = { ...flow, fundCode: { type: 'string' }, fundName: { type: 'string' }, profit: amount, returnPercent: nullableNumber }
const analysisSchema = responseSchema({
    type: 'object',
    required: [
        'period', 'status', 'fundCount', 'baselineDate', 'endDate', 'returnPercent', 'maxDrawdown', 'issues',
        'totalProfit', 'cashFlow', 'contributions'
    ],
    properties: {
        period: periodSchema,
        status: { type: 'string', enum: ['ready', 'empty', 'incomplete'] },
        fundCount: { type: 'integer' },
        baselineDate: nullableString,
        endDate: nullableString,
        returnPercent: nullableNumber,
        maxDrawdown: nullableNumber,
        totalProfit: nullableNumber,
        cashFlow: { type: ['object', 'null'], required: Object.keys(flow), properties: flow },
        contributions: {
            type: 'array',
            items: { type: 'object', required: Object.keys(contribution), properties: contribution }
        },
        issues: {
            type: 'array',
            items: {
                type: 'object',
                required: ['reason', 'fundCode', 'date'],
                properties: { reason: { type: 'string' }, fundCode: nullableString, date: nullableString }
            }
        }
    }
})

/** 固定路径由 Fastify 优先匹配，保留单只基金的动态路由。 */
const assetAnalysis: FastifyPluginAsync = async (fastify) => {
    fastify.get<AnalysisRequest>('/api/assets/analysis', {
        preHandler: authenticateLedger,
        schema: {
            querystring: {
                type: 'object',
                propertyNames: { enum: ['period'] },
                properties: { period: periodSchema }
            },
            response: { 200: analysisSchema }
        }
    }, getAssetAnalysis)
}

/**
 * 查询当前持有基金的区间收益率、最大回撤、盈亏贡献与现金流。
 *
 * @remarks 仅使用认证账本的有效交易及本地确认净值，不触发外部采集。
 * @param request 提供认证后的用户和查询周期，未指定周期时取近一个月
 * @param reply 账本未配置时返回服务不可用
 * @returns 指标、分基金贡献、现金流合计、实际日期及缺数说明，空仓和数据不足仍返回成功响应
 */
async function getAssetAnalysis(request: FastifyRequest<AnalysisRequest>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return ledgerNotConfigured(reply)

    const today = getBeijingDate()
    const { trades, quotes } = store.getLedgerData(request.ledgerUserId)
    const active = trades.filter((trade) => !trade.voided && trade.date <= today)
    const positions = calculatePositions(active, quotes)
    const held = new Set(positions.filter((position) => position.shares > 0).map((position) => position.fundCode))
    const selected = active.filter((trade) => held.has(trade.fundCode))
    const history = new Map<string, Quote[]>()
    // getLedgerData 按交易日期升序返回，同一基金只从首次建仓日起读取一次。
    for (const { fundCode, date } of selected) {
        if (!history.has(fundCode)) history.set(fundCode, store.getNavHistory(fundCode, date))
    }

    const period = request.query.period ?? '1m'
    const data = calculateAssetAnalysis(selected, history, period, today, historyTarget(store), knownTradingDay)
    const messages = {
        ready: '已计算持仓区间收益、最大回撤、基金贡献与现金流',
        empty: '当前账本暂无持有基金',
        incomplete: '确认数据不足，暂时无法计算区间收益和最大回撤'
    }
    return success(data, messages[data.status])
}

export default assetAnalysis
