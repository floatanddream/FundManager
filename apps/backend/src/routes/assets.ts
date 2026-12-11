import { success, failure } from '../response.js'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { calculatePosition } from '../ledger/calculations.js'
import { authenticateLedger, ledgerNotConfigured, toTradeResponse, withDisplayFundName } from '../ledger/http.js'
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
    fastify.get('/api/assets', { preHandler: authenticateLedger }, getAssets)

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
    }, getFundPosition)
}

/**
 * 查询当前账本中一只基金的持仓及交易明细。
 *
 * @remarks 使用最近确认净值估值。尚无确认净值时，使用最近一笔交易净值。
 * @param request 包含基金代码和认证后的账本用户
 * @param reply 用于设置当前 HTTP 响应的状态码
 * @returns 基金持仓和按日期倒序排列的交易。账本无该基金交易时返回 404
 */
async function getFundPosition(request: FastifyRequest<{ Params: FundParams }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId

    if (!store || !userId) {
        return reply.code(503).send(ledgerNotConfigured())
    }

    const { fundCode } = request.params
    const { trades, quotes } = store.getFundData(userId, fundCode)

    if (trades.length === 0) {
        return reply.code(404).send(failure('FUND_NOT_FOUND', `账本中没有基金 ${fundCode} 的交易记录`))
    }

    const position = calculatePosition(trades, quotes.get(fundCode) ?? null)
    const responseTrades = [...trades]
        .sort((left, right) => right.date.localeCompare(left.date)
            || right.createdAt.localeCompare(left.createdAt))
        .map(toTradeResponse)

    const { names } = await request.server.getFundCatalog()
    return success({
        position: withDisplayFundName(position, names),
        trades: responseTrades.map((trade) => withDisplayFundName(trade, names))
    }, `已查询基金 ${fundCode} 的资产详情`)
}

/**
 * 汇总当前账本的持仓市值、成本和盈亏。
 *
 * @remarks 只展示仍持有的基金。已实现盈亏包含已清仓基金。
 * @param request 提供认证后的账本用户
 * @param reply 用于设置当前 HTTP 响应的状态码
 * @returns 持仓列表和资产汇总，空账本也返回完整汇总结构
 */
async function getAssets(request: FastifyRequest, reply: FastifyReply) {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId

    if (!store || !userId) {
        return reply.code(503).send(ledgerNotConfigured())
    }

    const { trades, quotes } = store.getLedgerData(userId)
    const allPositions = calculatePositions(trades, quotes)
    const positions = allPositions.filter((position) => position.shares > 0)

    const summary = summarizeAssets(positions, allPositions)
    if (!positions.length) {
        return success(summary, '已查询账本资产汇总，当前暂无持有基金')
    }
    const { names } = await request.server.getFundCatalog()
    const data = { ...summary, positions: positions.map((position) => withDisplayFundName(position, names)) }
    return success(data, `已查询账本资产汇总，共 ${positions.length} 只持有基金`)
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
