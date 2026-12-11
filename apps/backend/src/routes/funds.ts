import type { FastifyPluginAsync } from 'fastify'
import { authenticateLedger } from '../ledger/http.js'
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
    }, async (request, reply) => {
        const { fundCode } = request.params
        if (!fastify.ledgerStore || !request.ledgerUserId) {
            return reply.code(503).send(failure('LEDGER_NOT_CONFIGURED', '账本服务尚未配置'))
        }
        const catalog = await fastify.getFundCatalog()
        const catalogName = catalog.names.get(fundCode)
        if (catalogName) {
            return success({ fundName: catalogName })
        }

        const savedTrade = fastify.ledgerStore.listTrades(request.ledgerUserId).find((trade) => trade.fundCode === fundCode)
        if (savedTrade) {
            return success({ fundName: savedTrade.fundName })
        }
        if (!catalog.available) {
            return reply.code(503).send(failure('FUND_CATALOG_UNAVAILABLE', '基金目录暂不可用，请手动填写基金名称'))
        }
        return reply.code(404).send(failure('FUND_NOT_FOUND', '未查到基金名称，请手动填写'))
    })
}

export default funds
