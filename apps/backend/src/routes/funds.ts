import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { failure, success } from '../response.js'

interface FundParams {
    fundCode: string;    //基金代码(必填)
}

const funds: FastifyPluginAsync = async (fastify) => {
    fastify.get<{ Params: FundParams }>('/api/funds/:fundCode/name', {
        preHandler: authenticateLedger,
        schema: {
            params: {
                type: 'object',
                required: ['fundCode'],
                properties: { fundCode: { type: 'string', pattern: '^[0-9]{6}$' } }
            }
        }
    }, getFundName)
}

async function getFundName(request: FastifyRequest<{ Params: FundParams }>, reply: FastifyReply) {
    const { fundCode } = request.params
    if (!request.server.ledgerStore || !request.ledgerUserId) {
        return reply.code(503).send(ledgerNotConfigured())
    }
    const catalog = await request.server.getFundCatalog()
    const catalogName = catalog.names.get(fundCode)
    if (catalogName) {
        return success({ fundName: catalogName }, `已从基金目录查询到基金 ${fundCode} 的名称`)
    }

    const savedTrade = request.server.ledgerStore.listTrades(request.ledgerUserId).find((trade) => trade.fundCode === fundCode)
    if (savedTrade) {
        return success({ fundName: savedTrade.fundName }, `已从账本交易记录查询到基金 ${fundCode} 的名称`)
    }
    if (!catalog.available) {
        return reply.code(503).send(failure('FUND_CATALOG_UNAVAILABLE', '基金目录暂不可用，请手动填写基金名称'))
    }
    return reply.code(404).send(failure('FUND_NOT_FOUND', `未查到基金 ${fundCode} 的名称，请检查代码或手动填写`))
}

export default funds
