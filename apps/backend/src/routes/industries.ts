import type { IndustryView, FundIndustriesResponse, IndustryReport } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { fetchIndustryReport } from '../funds/industries.js'
import { calculatePositions } from '../ledger/calculations.js'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { stockIndustries, summarizeIndustries, summarizeAllocation } from '../ledger/industries.js'
import { responseSchema, sendFailure, success } from '../response.js'

interface FundRequest {
    Params: { fundCode: string };    //六位基金代码(必填)
}

const number = { type: 'number' }
const string = { type: 'string' }
const fundFields = { fundCode: string, fundName: string, reportDate: string }
const contribution = {
    type: 'object',
    properties: { ...fundFields, value: number, stocks: { type: 'array', items: string } }
}
const portfolio = {
    type: 'object',
    properties: {
        totalValue: number,
        coverage: number,
        unknownValue: number,
        unknownWeight: number,
        industries: {
            type: 'array',
            items: {
                type: 'object',
                properties: { name: string, value: number, weight: number, funds: { type: 'array', items: contribution } }
            }
        },
        funds: {
            type: 'array',
            items: { type: 'object', properties: { ...fundFields, reportDate: { type: ['string', 'null'] } } }
        }
    }
}

/** 组合行业只读本地报告，单基金行业也可查询未持有的基金。 */
const industries: FastifyPluginAsync = async (fastify) => {
    fastify.get('/api/assets/allocation', { preHandler: authenticateLedger }, getAllocation)

    fastify.get<{ Querystring: { view?: IndustryView } }>('/api/assets/industries', {
        preHandler: authenticateLedger,
        schema: {
            querystring: { type: 'object', properties: { view: { type: 'string', enum: ['official', 'latest', 'full'] } } },
            response: { 200: responseSchema(portfolio) }
        }
    }, getAssetIndustries)

    fastify.get<FundRequest>('/api/funds/:fundCode/industries', {
        preHandler: authenticateLedger,
        schema: {
            params: {
                type: 'object',
                required: ['fundCode'],
                properties: { fundCode: { type: 'string', pattern: '^[0-9]{6}$' } }
            },
            response: {
                200: responseSchema({
                    type: ['object', 'null'],
                    properties: {
                        fundCode: string,
                        reportDate: string,
                        industries: { type: 'array', items: { type: 'object', properties: { name: string, weight: number } } }
                    }
                })
            }
        }
    }, getFundIndustries)
}

/**
 * 汇总当前持仓的行业分布、报告期和未覆盖的市值。
 *
 * @param request 经过认证的账本请求
 * @param reply 账本不可用时设置响应状态
 * @returns 按市值排序的行业及每只基金的折算金额
 * @remarks 仅读取当前用户的持仓，共用公开报告，缺少报告时保留对应市值。
 */
async function getAssetIndustries(request: FastifyRequest<{ Querystring: { view?: IndustryView } }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return ledgerNotConfigured(reply)
    const positions = await currentPositions(request, request.ledgerUserId)
    const view = request.query.view ?? 'official'
    const reports = new Map<string, IndustryReport>()
    if (view === 'official') {
        for (const { fundCode } of positions) {
            const report = store.getIndustryReport(fundCode)
            if (report) reports.set(fundCode, report)
        }
    } else {
        const holdings = store.getOverlapReports(positions.map(position => position.fundCode), view)
        for (const [fundCode, holding] of holdings) {
            const report = stockIndustries(fundCode, holding)
            if (report) reports.set(fundCode, report)
        }
    }
    const data = summarizeIndustries(positions, reports)
    return success(data, `已汇总 ${positions.length} 只持有基金的行业分布，识别到 ${data.industries.length} 个行业`)
}

/**
 * 查询一只基金最近披露的行业配置。
 *
 * @param request 账本身份和基金代码
 * @param reply 本地没有报告且无法采集时设置响应状态
 * @returns 单个报告期的行业及其占基金净值比例，无披露时返回空值
 * @remarks 需要账本认证。首次查询时可补采公开报告并保存，不改动个人交易。
 */
async function getFundIndustries(request: FastifyRequest<FundRequest>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    if (!store) return ledgerNotConfigured(reply)
    const { fundCode } = request.params
    let report = store.getIndustryReport(fundCode)
    if (!report) {
        const url = process.env.FUND_NAV_COLLECTOR_URL?.trim()
        if (!url) return sendFailure(reply, 503, 'COLLECTOR_NOT_CONFIGURED', '未配置采集服务，暂时无法获取行业配置')
        try {
            report = await fetchIndustryReport(url, fundCode, request.signal)
        } catch (err) {
            request.log.warn({ err, fundCode }, '基金行业配置采集失败')
            return sendFailure(reply, 502, 'INDUSTRY_FETCH_FAILED', '暂时无法获取基金行业配置，请稍后重试')
        }
        if (report) store.saveIndustryReport(report)
    }
    const msg = report ? `已查询基金 ${fundCode} 截至 ${report.reportDate} 的行业配置` : `基金 ${fundCode} 暂无行业披露`
    return success<FundIndustriesResponse>(report, msg)
}

// 两种视图使用同一账本持仓、估值和基金目录。
async function currentPositions(request: FastifyRequest, userId: string) {
    const { trades, quotes } = request.server.ledgerStore!.getLedgerData(userId)
    const positions = calculatePositions(trades, quotes).filter((position) => position.shares > 0)
    if (!positions.length) return []
    const { names } = await request.server.getFundCatalog()
    return positions.map((position) => ({ ...position, fundName: names.get(position.fundCode) ?? position.fundName }))
}

/**
 * 折算当前组合各类资产的金额，并单列未披露部分和其他资产及负债净额。
 *
 * @param request 经过认证的账本请求
 * @param reply 账本不可用时设置响应状态
 * @returns 各类别金额、占净值比例和各只基金的报告期
 * @remarks 仅读取本地有效持仓和已保存的资产报告。
 */
async function getAllocation(request: FastifyRequest, reply: FastifyReply) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return ledgerNotConfigured(reply)
    const positions = await currentPositions(request, request.ledgerUserId)
    return success(summarizeAllocation(positions, store), `已汇总 ${positions.length} 只持有基金的资产配置`)
}

export default industries
