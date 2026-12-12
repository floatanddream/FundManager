import type { AssetSummaryResponse, PositionDetailResponse, PositionResponse, ReconciliationRow } from '@fundmanager/contracts'
import { success, failure, responseSchema } from '../response.js'
import { tradeResponseSchema } from '../ledger/trade-validation.js'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { getBeijingDate } from '../funds/trading-calendar.js'
import { calculateIntradayValuation, calculatePosition, calculatePositions } from '../ledger/calculations.js'
import { authenticateLedger, ledgerNotConfigured, toTradeResponse, withDisplayFundName } from '../ledger/http.js'
import type { Position } from '../ledger/types.js'

interface FundParams {
    fundCode: string;    //基金代码(必填)
}

/** 注册当前账本的持仓与资产详情 API。 */
const assets: FastifyPluginAsync = async (fastify) => {
    fastify.get('/api/assets', { preHandler: authenticateLedger }, getAssets)

    const options = {
        preHandler: authenticateLedger,
        schema: {
            params: {
                type: 'object',
                required: ['fundCode'],
                properties: { fundCode: { type: 'string', pattern: '^[0-9A-Za-z]{1,20}$' } }
            }
        }
    }
    fastify.get<{ Params: FundParams }>('/api/assets/:fundCode', options, getFundPosition)
    fastify.get<{ Params: FundParams }>('/api/assets/:fundCode/reconciliation', {
        preHandler: authenticateLedger,
        schema: {
            ...options.schema,
            response: {
                200: responseSchema({
                    type: 'array',
                    items: {
                        type: 'object',
                        required: ['trade', 'shares', 'cost'],
                        properties: { trade: tradeResponseSchema, shares: { type: 'number' }, cost: { type: 'number' } }
                    }
                })
            }
        }
    }, getReconciliation)
}

/**
 * 按确认及入账顺序返回每笔有效交易后的持有份额与剩余成本。
 *
 * @param request 包含目标基金代码和账本身份
 * @param reply 未配置账本时设置响应状态
 * @returns 有效交易和对应余额，全部作废时返回空数组
 * @remarks 只计算当前用户的已确认交易，不保存用户填写的平台数据。
 */
async function getReconciliation(request: FastifyRequest<{ Params: FundParams }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return reply.code(503).send(ledgerNotConfigured())
    const { fundCode } = request.params
    const { trades } = store.getFundData(request.ledgerUserId, fundCode)
    const active = trades.filter((trade) => !trade.voided)
    const rows: ReconciliationRow[] = []
    if (active.length) {
        calculatePosition(active, null, (trade, shares, cost) => {
            rows.push({ trade: toTradeResponse(trade), shares, cost })
        })
    }
    return success(rows, `已核算基金 ${fundCode} 的 ${rows.length} 笔有效交易`)
}

/**
 * 查询当前账本中一只基金的持仓及交易明细。
 *
 * @remarks 使用最近确认净值估值，无确认净值时用最近交易净值。盘中估值独立返回，今日确认后停止展示。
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

    const active = trades.filter((trade) => !trade.voided)
    if (active.length === 0) {
        const msg = trades.length ? `基金 ${fundCode} 的交易均已作废` : `账本中没有基金 ${fundCode} 的交易记录`
        return reply.code(404).send(failure('FUND_NOT_FOUND', msg))
    }

    const quote = quotes.get(fundCode)
    const position = withAvailableShares(calculatePosition(active, quote ?? null), store.getFrozenShares(userId))
    const today = getBeijingDate()
    const estimate = position.shares > 0 && (!quote || quote.navDate < today) ? store.getLatestIntradayEstimate(fundCode, today) : null
    const responseTrades = [...trades]
        .sort((left, right) => right.date.localeCompare(left.date)
            || right.createdAt.localeCompare(left.createdAt))
        .map(toTradeResponse)

    const { names } = await request.server.getFundCatalog()
    return success<PositionDetailResponse>({
        position: withDisplayFundName(position, names),
        trades: responseTrades.map((trade) => withDisplayFundName(trade, names)),
        intradayEstimate: estimate ? {
            tradeDate: estimate.tradeDate,
            estimatedAt: estimate.estimatedAt,
            nav: estimate.nav,
            changePercent: estimate.changePercent,
            ...calculateIntradayValuation(position, estimate.nav)
        } : null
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
    const frozen = store.getFrozenShares(userId)
    const positions = allPositions.filter((position) => position.shares > 0).map((position) => withAvailableShares(position, frozen))

    const summary = summarizeAssets(positions, allPositions)
    if (!positions.length) {
        return success(summary, '已查询账本资产汇总，当前暂无持有基金')
    }
    const { names } = await request.server.getFundCatalog()
    const data: AssetSummaryResponse = { ...summary, positions: positions.map((position) => withDisplayFundName(position, names)) }
    return success(data, `已查询账本资产汇总，共 ${positions.length} 只持有基金`)
}

// 待确认赎回只影响可用份额，持有份额和市值仍按已确认交易计算。
function withAvailableShares(position: Position, frozen: Map<string, number>): PositionResponse {
    const reserved = frozen.get(position.fundCode) ?? 0
    const availableShares = (Math.round(position.shares * 1e6) - Math.round(reserved * 1e6)) / 1e6
    return { ...position, availableShares }
}

// 汇总持仓市值、成本和已实现盈亏。
function summarizeAssets(positions: PositionResponse[], allPositions: Position[]): AssetSummaryResponse {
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
