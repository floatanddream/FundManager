import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import type { FundDisclosureResponse, FundPortfolioResponse } from '@fundmanager/contracts'
import { summarizeAllocation } from '../funds/disclosure-allocation.js'
import { summarizeIndustry } from '../funds/disclosure-industry.js'
import { summarizeTopHoldings } from '../funds/disclosure-top.js'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { responseSchema, sendFailure, success } from '../response.js'

interface FundParams {
    fundCode: string    //六位基金代码(必填)
}

const text = { type: 'string' }
const params = { type: 'object', required: ['fundCode'], properties: { fundCode: { type: 'string', pattern: '^[0-9]{6}$' } } }
const holding = { code: text, name: text, weight: { type: 'number' } }
const weight = { type: ['number', 'null'] }
const allocation = {
    type: 'object', required: ['reportDate', 'stock', 'bond', 'cash'],
    properties: { reportDate: text, stock: weight, bond: weight, cash: weight, depositaryReceipts: weight }
}
const stock = {
    type: 'object', required: ['code', 'name', 'weight', 'industry'],
    properties: {
        ...holding, industry: { type: ['string', 'null'] },
        market: { type: 'string', enum: ['CN', 'unknown'] }
    }
}
const report = {
    type: 'object', required: ['reportDate', 'full', 'stocks'],
    properties: { reportDate: text, full: { type: 'boolean' }, stocks: { type: 'array', items: stock } }
}
const portfolio = {
    type: 'object', required: ['fundCode', 'allocations', 'reports', 'status', 'refreshing'],
    properties: {
        fundCode: text, allocations: { type: 'array', items: allocation }, reports: { type: 'array', items: report },
        status: { type: 'string', enum: ['ready', 'pending', 'empty', 'partial', 'unavailable'] }, refreshing: { type: 'boolean' }
    }
}

const industry = {
    type: 'object', required: ['reportDate', 'full', 'coverage', 'industries'],
    properties: {
        reportDate: text, full: { type: 'boolean' }, coverage: weight,
        industries: { type: 'array', items: {
            type: 'object', required: ['name', 'weight', 'stocks'],
            properties: {
                name: text, weight: { type: 'number' },
                stocks: { type: 'array', items: { type: 'object', properties: holding } }
            }
        } }
    }
}
const topHoldings = {
    type: 'object', required: ['reportDate', 'previousDate', 'full', 'total', 'stocks'],
    properties: {
        reportDate: text, previousDate: { type: ['string', 'null'] }, full: { type: 'boolean' }, total: { type: 'number' },
        stocks: { type: 'array', items: {
            type: 'object', required: ['code', 'name', 'weight', 'change', 'entered'],
            properties: { ...holding, change: weight, entered: { type: 'boolean' } }
        } }
    }
}
const summary = {
    type: 'object', required: ['fundCode', 'allocations', 'industries', 'topHoldings', 'status', 'refreshing'],
    properties: {
        fundCode: text, status: portfolio.properties.status, refreshing: { type: 'boolean' },
        allocations: { type: 'array', items: {
            ...allocation, required: [...allocation.required, 'other'], properties: { ...allocation.properties, other: weight }
        } },
        industries: { type: 'array', items: industry },
        topHoldings: { type: 'array', items: topHoldings }
    }
}

/** 基金详情的公开持仓与个人账本持仓分别查询。 */
const fundPortfolio: FastifyPluginAsync = async (fastify) => {
    fastify.get<{ Params: FundParams }>('/api/funds/:fundCode/portfolio', {
        preHandler: authenticateLedger,
        schema: {
            params,
            response: { 200: responseSchema(portfolio) }
        }
    }, getFundPortfolio)
    fastify.get<{ Params: FundParams }>('/api/funds/:fundCode/portfolio/summary', {
        preHandler: authenticateLedger,
        schema: { params, response: { 200: responseSchema(summary) } }
    }, getDisclosureSummary)
}

/**
 * 获取基金最近十二期公开资产配置和同期持仓，首次查询触发后台采集。
 * @param request 当前账本会话及基金代码
 * @param reply 返回目录不存在或账本未配置的错误
 * @returns 分期披露数据、可用状态和后台刷新标记
 * @remarks 需要账本认证。未持有也可查询，后台同步只写入公开披露表。
 */
async function getFundPortfolio(request: FastifyRequest<{ Params: FundParams }>, reply: FastifyReply) {
    const data = readPortfolio(request, reply)
    if (!data) return reply
    return success(data, portfolioMessage(data))
}

/**
 * 按基金各期披露计算资产分布、申万二级行业和十大重仓的变化。
 * @param request 当前账本会话和基金代码
 * @param reply 返回认证配置缺失或目录中没有该基金的错误
 * @returns 三个独立视图的可用报告期和同一次采集的状态
 * @remarks 需要账本认证，复用原始持仓的后台同步，不读取个人持仓。
 */
async function getDisclosureSummary(request: FastifyRequest<{ Params: FundParams }>, reply: FastifyReply) {
    const source = readPortfolio(request, reply)
    if (!source) return reply
    const { fundCode, allocations, reports, status, refreshing } = source
    // 行业页只切换最新季度与最近完整持仓，两者同日时只返回一份。
    const complete = reports.find((report) => report.full)
    const data: FundDisclosureResponse = {
        fundCode, status, refreshing,
        allocations: allocations.map(summarizeAllocation),
        industries: reports.filter((report, index) => index === 0 || report === complete).map(summarizeIndustry),
        topHoldings: summarizeTopHoldings(reports)
    }
    return success(data, portfolioMessage(source))
}

function readPortfolio(request: FastifyRequest<{ Params: FundParams }>, reply: FastifyReply) {
    const { catalogStore, ledgerStore, fundPortfolios } = request.server
    if (!catalogStore || !ledgerStore || !request.ledgerUserId) {
        ledgerNotConfigured(reply)
        return
    }
    const { fundCode } = request.params
    if (!catalogStore.getFund(fundCode)) {
        sendFailure(reply, 404, 'FUND_NOT_FOUND', `未找到基金 ${fundCode}`)
        return
    }
    return fundPortfolios.read(fundCode)
}

function portfolioMessage({ fundCode, allocations, reports, status }: FundPortfolioResponse) {
    return {
        ready: `已读取基金 ${fundCode} 的 ${allocations.length} 期资产配置和 ${reports.length} 期持仓`,
        pending: `正在采集基金 ${fundCode} 的持仓披露`,
        empty: `基金 ${fundCode} 暂无持仓披露`,
        partial: `基金 ${fundCode} 的披露同步未完成，已返回已有数据`,
        unavailable: `暂时无法获取基金 ${fundCode} 的持仓披露`
    }[status]
}

export default fundPortfolio
