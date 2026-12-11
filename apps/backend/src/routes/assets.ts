import { success, failure } from '../response.js'
import type { FastifyPluginAsync } from 'fastify'
import { calculatePosition } from '../ledger/calculations.js'
import { authenticateLedger, toTradeResponse, withDisplayFundName } from '../ledger/http.js'
import type { Position, Quote, Trade } from '../ledger/types.js'

interface AssetsSummary {
    positions: Position[];    //当前持仓列表(必填)

    totalValue: number;    //持仓总市值(必填)

    totalCost: number;    //当前持有成本(必填)

    holdingProfit: number;    //持有盈亏(必填)

    realizedProfit: number;    //累计已实现盈亏(必填)
}

interface FundParams {
    fundCode: string;    //基金代码(必填)
}

/** 注册当前账本的持仓与资产详情 API。 */
const assets: FastifyPluginAsync = async (fastify) => {
    fastify.get('/api/assets', { preHandler: authenticateLedger }, async (request, reply) => {
        const store = fastify.ledgerStore
        const userId = request.ledgerUserId

        if (!store || !userId) {
            return reply.code(503).send(failure('LEDGER_NOT_CONFIGURED', '账本服务尚未配置'))
        }

        const { trades, quotes } = store.getLedgerData(userId)
        const allPositions = calculatePositions(trades, quotes)
        const positions = allPositions.filter((position) => position.shares > 0)

        const summary = summarizeAssets(positions, allPositions)
        if (!positions.length) {
            return success(summary)
        }
        const { names } = await fastify.getFundCatalog()
        return success({ ...summary, positions: positions.map((position) => withDisplayFundName(position, names)) })
    })

    fastify.get<{ Params: FundParams }>('/api/assets/:fundCode', {
        preHandler: authenticateLedger,
        schema: {
            params: {
                type: 'object',
                required: ['fundCode'],
                properties: {
                    fundCode: { type: 'string', minLength: 1, maxLength: 20, pattern: '^[0-9A-Za-z]+$' }
                }
            }
        }
    }, async (request, reply) => {
        const store = fastify.ledgerStore
        const userId = request.ledgerUserId

        if (!store || !userId) {
            return reply.code(503).send(failure('LEDGER_NOT_CONFIGURED', '账本服务尚未配置'))
        }

        const { trades, quotes } = store.getFundData(userId, request.params.fundCode)

        if (trades.length === 0) {
            return reply.code(404).send(failure('FUND_NOT_FOUND', '账本中没有该基金的交易记录'))
        }

        const position = calculatePosition(trades, quotes.get(request.params.fundCode) ?? null)
        const responseTrades = [...trades]
            .sort((left, right) => right.date.localeCompare(left.date)
                || right.createdAt.localeCompare(left.createdAt))
            .map(toTradeResponse)

        const { names } = await fastify.getFundCatalog()
        return success({
            position: withDisplayFundName(position, names),
            trades: responseTrades.map((trade) => withDisplayFundName(trade, names))
        })
    })
}

// 按基金代码分组交易并计算各基金持仓。
function calculatePositions(trades: Trade[], quotes: Map<string, Quote>): Position[] {
    const tradesByFund = new Map<string, Trade[]>()

    for (const trade of trades) {
        const fundTrades = tradesByFund.get(trade.fundCode) ?? []
        fundTrades.push(trade)
        tradesByFund.set(trade.fundCode, fundTrades)
    }

    return [...tradesByFund.entries()].map(([fundCode, fundTrades]) => {
        return calculatePosition(fundTrades, quotes.get(fundCode) ?? null)
    })
}

// 汇总持仓市值、成本和已实现盈亏。
function summarizeAssets(positions: Position[], allPositions: Position[]): AssetsSummary {
    const totalValue = sumMoney(positions.map((position) => position.value))
    const totalCost = sumMoney(positions.map((position) => position.cost))

    return {
        positions,
        totalValue,
        totalCost,
        holdingProfit: roundMoney(totalValue - totalCost),
        realizedProfit: sumMoney(allPositions.map((position) => position.realizedProfit))
    }
}

// 将金额列表相加并保留两位小数。
function sumMoney(amounts: number[]): number {
    return roundMoney(amounts.reduce((total, amount) => total + amount, 0))
}

// 将金额按分四舍五入。
function roundMoney(amount: number): number {
    return Math.round((amount + Number.EPSILON) * 100) / 100
}

export default assets
