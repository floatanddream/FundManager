import type { FundReturnsResponse } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { calculateFundReturns } from '../funds/fund-returns.js'
import { fetchFundPerformance } from '../funds/performance.js'
import { authenticateLedger } from '../ledger/http.js'
import { sendFailure, responseSchema, success } from '../response.js'

interface FundReturnsRequest {
    Params: { fundCode: string };    //六位基金代码(必填)
}

const returnValues = {
    '1w': { type: ['number', 'null'] },
    '1m': { type: ['number', 'null'] },
    '3m': { type: ['number', 'null'] },
    '6m': { type: ['number', 'null'] },
    '1y': { type: ['number', 'null'] },
    '3y': { type: ['number', 'null'] },
    all: { type: ['number', 'null'] }
}

const dataSchema = {
    type: 'object',
    required: ['fundCode', 'asOf', 'returns', 'source'],
    properties: {
        fundCode: { type: 'string' },
        asOf: { type: ['string', 'null'], format: 'date' },
        returns: { type: 'object', required: Object.keys(returnValues), properties: returnValues },
        source: { type: 'string', enum: ['collector', 'unavailable', 'unsupported'] }
    }
}

/** 按基金代码查询七个阶段的历史净值收益，不要求当前账本持有。 */
const fundReturns: FastifyPluginAsync = async (fastify) => {
    fastify.get<FundReturnsRequest>('/api/funds/:fundCode/returns', {
        preHandler: authenticateLedger,
        schema: {
            params: {
                type: 'object',
                required: ['fundCode'],
                properties: { fundCode: { type: 'string', pattern: '^[0-9]{6}$' } }
            },
            response: { 200: responseSchema(dataSchema) }
        }
    }, getFundReturns)
}

/**
 * 复合平台每日涨跌幅，历史或档案不足时将相应阶段留空。
 * @param request 账本认证信息和六位基金代码
 * @param reply 用于返回数据库未配置或基金代码不存在
 * @returns 七个阶段收益、最近有效净值日期和数据来源状态
 * @remarks 货币基金不套用净值涨跌口径；接口认证后可查询未持有基金。
 */
async function getFundReturns(request: FastifyRequest<FundReturnsRequest>, reply: FastifyReply) {
    const { catalogStore, fundProfiles } = request.server
    if (!catalogStore || !fundProfiles || !request.ledgerUserId) {
        return sendFailure(reply, 503, 'FUND_DATA_UNAVAILABLE', '基金资料存储尚未配置')
    }
    const fund = catalogStore.getFund(request.params.fundCode)
    if (!fund) return sendFailure(reply, 404, 'FUND_NOT_FOUND', `未找到基金 ${request.params.fundCode}`)

    const returns = (value: FundReturnsResponse['source']): FundReturnsResponse => ({
        fundCode: fund.fundCode,
        asOf: null,
        returns: { '1w': null, '1m': null, '3m': null, '6m': null, '1y': null, '3y': null, all: null },
        source: value
    })
    if ((fund.fundType ?? '').includes('货币')) {
        const data = returns('unsupported')
        return success(data, `基金 ${fund.fundCode} 为货币基金，暂不计算净值涨跌幅`)
    }

    const collectorUrl = process.env.FUND_NAV_COLLECTOR_URL?.trim()
    if (!collectorUrl) return success(returns('unavailable'), `基金 ${fund.fundCode} 暂无可用的历史净值服务`)
    try {
        const [points, establishedOn] = await Promise.all([
            fetchFundPerformance(collectorUrl, fund.fundCode),
            fundProfiles.getEstablishedOn(fund.fundCode)
        ])
        const calculated = calculateFundReturns(points, establishedOn)
        const data: FundReturnsResponse = {
            fundCode: fund.fundCode,
            ...calculated,
            source: 'collector'
        }
        return success(data, `已计算基金 ${fund.fundCode} 截至 ${data.asOf ?? '暂无净值'} 的阶段表现`)
    } catch (error) {
        request.log.warn({ err: error, fundCode: fund.fundCode }, '基金阶段表现暂不可用')
        return success(returns('unavailable'), `基金 ${fund.fundCode} 暂无可用的历史净值`)
    }
}

export default fundReturns
