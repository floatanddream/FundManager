import type { FundNavPoint, FundPerformanceQuery, FundPerformanceResponse } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { calculateFundPerformanceChange, fetchFundPerformance, toLocalFundPerformance } from '../funds/performance.js'
import { getBeijingDate } from '../funds/trading-calendar.js'
import { authenticateLedger } from '../ledger/http.js'
import { getRangeStart, resolveTrendRange, sampleByInterval } from '../ledger/profit-trend.js'
import { sendFailure, responseSchema, success } from '../response.js'

interface FundPerformanceRequest {
    Params: { fundCode: string };    //基金代码(必填)

    Querystring: FundPerformanceQuery;    //历史区间和取点粒度(必填)
}

const pointSchema = {
    type: 'object',
    required: ['date', 'nav', 'cumulativeNav', 'changePercent'],
    properties: {
        date: { type: 'string', format: 'date' },
        nav: { type: 'number' },
        cumulativeNav: { type: ['number', 'null'] },
        changePercent: { type: ['number', 'null'] }
    }
}

/** 供基金历史行情使用的查询接口，仅需账本认证，不要求当前账本持有该基金。 */
const fundPerformance: FastifyPluginAsync = async (fastify) => {
    fastify.get<FundPerformanceRequest>('/api/funds/:fundCode/performance', {
        preHandler: authenticateLedger,
        schema: {
            params: {
                type: 'object',
                required: ['fundCode'],
                properties: { fundCode: { type: 'string', pattern: '^[0-9]{6}$' } }
            },
            querystring: {
                type: 'object',
                properties: {
                    period: { type: 'string', enum: ['1w', '1m', '3m', '6m', '1y', '3y', 'all', 'custom'], default: 'all' },
                    interval: { type: 'string', enum: ['day', 'week', 'month', 'year'], default: 'day' },
                    startDate: { type: 'string', format: 'date' },
                    endDate: { type: 'string', format: 'date' }
                }
            },
            response: {
                200: responseSchema({
                    type: 'object',
                    required: ['fundCode', 'source', 'changePercent', 'points'],
                    properties: {
                        fundCode: { type: 'string' },
                        source: { type: 'string', enum: ['collector', 'local'] },
                        changePercent: { type: ['number', 'null'] },
                        points: { type: 'array', items: pointSchema }
                    }
                })
            }
        }
    }, getFundPerformance)
}

/**
 * 查询指定基金历史净值和所选区间的平台涨跌幅。
 *
 * @param request 账本身份、基金代码、日期范围和取点粒度
 * @param reply 用于返回日期范围无效或采集服务不可用等错误
 * @returns 指定区间按日、周、月或年取点的历史净值
 * @remarks 不要求基金属于当前账本；采集服务不可用时使用本地净值，并将区间涨跌幅置空。
 */
async function getFundPerformance(request: FastifyRequest<FundPerformanceRequest>, reply: FastifyReply) {
    const { fundCode } = request.params
    const today = getBeijingDate()
    const range = resolveTrendRange(request.query, today)
    if (!range) return sendFailure(reply, 400, 'INVALID_REQUEST', '请选择有效的起止日期，开始日不能晚于结束日，结束日不能晚于今天')

    const collectorUrl = process.env.FUND_NAV_COLLECTOR_URL?.trim()
    let source: FundPerformanceResponse['source'] = 'collector'
    let history: FundNavPoint[]
    if (collectorUrl) {
        try {
            history = await fetchFundPerformance(collectorUrl, fundCode)
        } catch (error) {
            request.log.warn({ err: error, fundCode }, '基金历史净值读取失败，改用本地净值')
            source = 'local'
            history = toLocalFundPerformance(request.server.ledgerStore!.getNavHistory(fundCode, '0001-01-01'))
        }
    } else {
        source = 'local'
        history = toLocalFundPerformance(request.server.ledgerStore!.getNavHistory(fundCode, '0001-01-01'))
    }

    // 休市日或当日净值尚未发布时，预设区间与阶段表现使用同一个截止日。
    const latest = history.findLast((point) => point.date <= today)?.date
    const start = latest && source === 'collector' && request.query.period !== 'custom'
        ? getRangeStart(request.query.period, latest) : range.start
    const dailyPoints = history.filter((point) => point.date >= start && point.date <= range.end)
    const data: FundPerformanceResponse = {
        fundCode,
        source,
        changePercent: source === 'collector' ? calculateFundPerformanceChange(dailyPoints) : null,
        points: sampleByInterval(dailyPoints, request.query.interval)
    }
    return success(data, `已查询基金 ${fundCode} 的历史净值，共 ${data.points.length} 个数据点`)
}

export default fundPerformance
