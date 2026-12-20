import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { responseSchema, sendFailure, success } from '../response.js'

interface FundParams {
    fundCode: string    //六位基金代码(必填)
}

const text = { type: 'string' }
const weight = { type: ['number', 'null'] }
const allocation = {
    type: 'object', required: ['reportDate', 'stock', 'bond', 'cash'],
    properties: { reportDate: text, stock: weight, bond: weight, cash: weight, depositaryReceipts: weight }
}
const stock = {
    type: 'object', required: ['code', 'name', 'weight', 'industry'],
    properties: {
        code: text, name: text, weight: { type: 'number' }, industry: { type: ['string', 'null'] },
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

/** 基金详情的公开持仓与个人账本持仓分别查询。 */
const fundPortfolio: FastifyPluginAsync = async (fastify) => {
    fastify.get<{ Params: FundParams }>('/api/funds/:fundCode/portfolio', {
        preHandler: authenticateLedger,
        schema: {
            params: { type: 'object', required: ['fundCode'], properties: { fundCode: { type: 'string', pattern: '^[0-9]{6}$' } } },
            response: { 200: responseSchema(portfolio) }
        }
    }, getFundPortfolio)
}

/**
 * 获取基金最近十二期公开资产配置和同期持仓，首次查询触发后台采集。
 * @param request 当前账本会话及基金代码
 * @param reply 返回目录不存在或账本未配置的错误
 * @returns 分期披露数据、可用状态和后台刷新标记
 * @remarks 需要账本认证。未持有也可查询，后台同步只写入公开披露表。
 */
async function getFundPortfolio(request: FastifyRequest<{ Params: FundParams }>, reply: FastifyReply) {
    const { catalogStore, ledgerStore, fundPortfolios } = request.server
    if (!catalogStore || !ledgerStore || !request.ledgerUserId) return ledgerNotConfigured(reply)
    const { fundCode } = request.params
    if (!catalogStore.getFund(fundCode)) return sendFailure(reply, 404, 'FUND_NOT_FOUND', `未找到基金 ${fundCode}`)
    const data = fundPortfolios.read(fundCode)
    const messages = {
        ready: `已读取基金 ${fundCode} 的 ${data.allocations.length} 期资产配置和 ${data.reports.length} 期持仓`,
        pending: `正在采集基金 ${fundCode} 的持仓披露`,
        empty: `基金 ${fundCode} 暂无持仓披露`,
        partial: `基金 ${fundCode} 的披露同步未完成，已返回已有数据`,
        unavailable: `暂时无法获取基金 ${fundCode} 的持仓披露`
    }
    return success(data, messages[data.status])
}

export default fundPortfolio
