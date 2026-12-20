import type { FundDetailResponse } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { calculatePosition } from '../ledger/calculations.js'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { responseSchema, sendFailure, success } from '../response.js'

interface FundParams {
    fundCode: string    //基金代码(必填)
}

const nullableText = { type: ['string', 'null'] }
const nullableNumber = { type: ['number', 'null'] }
const nullableList = { type: ['array', 'null'], items: { type: 'string' } }
const tagList = {
    type: 'array',
    items: { type: 'object', properties: { tagCode: { type: 'string' }, tagName: { type: 'string' } } }
}
const dataSchema = {
    type: 'object',
    required: [
        'basic', 'quote', 'profile', 'status', 'tags', 'holding', 'refreshing', 'profileUpdatedAt', 'statusUpdatedAt', 'isEtf', 'market'
    ],
    properties: {
        isEtf: { type: ['boolean', 'null'] },
        market: nullableText,
        basic: {
            type: 'object', required: ['fundCode', 'fundName', 'fundType'],
            properties: { fundCode: { type: 'string' }, fundName: { type: 'string' }, fundType: nullableText }
        },
        quote: { type: ['object', 'null'], properties: {
            nav: nullableNumber, navDate: nullableText, dailyChangePercent: nullableNumber, cumulativeNav: nullableNumber
        } },
        profile: { type: ['object', 'null'], properties: {
            fullName: nullableText, company: nullableText, managers: nullableList, establishedOn: nullableText,
            netAssetsYi: nullableNumber, reportDate: nullableText, benchmark: nullableText
        } },
        status: { type: ['object', 'null'], properties: { riskLabel: nullableText, tradingStatus: nullableList } },
        tags: { type: 'object', properties: { industries: tagList, concepts: tagList } },
        holding: { type: 'object', properties: { isHeld: { type: 'boolean' }, shares: { type: 'number' } } },
        refreshing: { type: 'boolean' }, profileUpdatedAt: nullableText, statusUpdatedAt: nullableText
    }
}

/** 查询单只基金的本地行情、公开资料、主题和当前账本持仓。 */
const fundDetail: FastifyPluginAsync = async (fastify) => {
    fastify.get<{ Params: FundParams }>('/api/funds/:fundCode', {
        preHandler: authenticateLedger,
        schema: {
            params: { type: 'object', required: ['fundCode'], properties: { fundCode: { type: 'string', pattern: '^[0-9]{6}$' } } },
            response: { 200: responseSchema(dataSchema) }
        }
    }, getFundDetail)
}

/**
 * 按代码查询基金详情，首次访问时立即返回目录数据并后台补充档案。
 * @param request 包含基金代码和认证后的当前账本用户
 * @param reply 用于返回缺少账本或基金不存在的错误
 * @returns 公共基金资料、主题、行情和当前用户的持有份额
 * @remarks 要求账本认证。资料首次采集时不会阻塞页面响应。
 */
async function getFundDetail(request: FastifyRequest<{ Params: FundParams }>, reply: FastifyReply) {
    const { catalogStore, ledgerStore, fundProfiles } = request.server
    if (!catalogStore || !ledgerStore || !request.ledgerUserId || !fundProfiles) return ledgerNotConfigured(reply)
    const { fundCode } = request.params
    const fund = catalogStore.getFund(fundCode)
    if (!fund) return sendFailure(reply, 404, 'FUND_NOT_FOUND', `未找到基金 ${fundCode}`)

    void fundProfiles.get(fundCode).catch((error: unknown) => request.log.warn({ err: error, fundCode }, '基金资料读取失败'))
    const cached = fundProfiles.getCached(fundCode)
    const refreshing = fundProfiles.isRefreshing(fundCode)
    const quote = catalogStore.getQuote(fundCode)
    const tags = catalogStore.listFundTags(fundCode)
    const trades = ledgerStore.getFundData(request.ledgerUserId, fundCode).trades.filter((trade) => !trade.voided)
    const shares = trades.length ? calculatePosition(trades, null).shares : 0
    const market = catalogStore.getEtfMarket(fundCode)
    const data: FundDetailResponse = {
        market,
        isEtf: market ? true : catalogStore.getState('etfs')?.lastSuccessAt ? false : null,
        basic: { fundCode, fundName: fund.fundName, fundType: fund.fundType ?? '未分类' },
        quote: quote ? {
            nav: quote.nav,
            navDate: quote.navDate,
            dailyChangePercent: quote.dailyChangePercent,
            cumulativeNav: quote.cumulativeNav
        } : null,
        profile: cached.details,
        status: cached.status,
        tags: {
            industries: tags.filter((tag) => tag.category === 'industry').map(({ tagCode, tagName }) => ({ tagCode, tagName })),
            concepts: tags.filter((tag) => tag.category === 'concept').map(({ tagCode, tagName }) => ({ tagCode, tagName }))
        },
        holding: { isHeld: shares > 0, shares },
        refreshing,
        profileUpdatedAt: cached.profileUpdatedAt,
        statusUpdatedAt: cached.statusUpdatedAt
    }
    return success(data, `已读取基金 ${fundCode} 的详情`)
}

export default fundDetail
