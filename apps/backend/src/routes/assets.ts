import type { AssetSummaryResponse, PositionDetailResponse, PositionResponse, ReconciliationRow } from '@fundmanager/contracts'
import type { ProfitHistoryQuery, ProfitHistoryResponse } from '@fundmanager/contracts'
import { historyTarget, isHistoryTradingDay } from '../funds/nav-history.js'
import { calculateProfitHistory, calculateUnitCost } from '../ledger/profit-history.js'
import type { LedgerStore } from '../ledger/store.js'
import { success, failure, responseSchema } from '../response.js'
import { tradeResponseSchema } from '../ledger/trade-validation.js'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { getBeijingDate } from '../funds/trading-calendar.js'
import { calculateIntradayValuation, calculatePosition, calculatePositions } from '../ledger/calculations.js'
import { authenticateLedger, ledgerNotConfigured, toTradeResponse, withDisplayFundName } from '../ledger/http.js'
import type { Position, Trade } from '../ledger/types.js'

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
    const date = { type: 'string', format: 'date' }
    fastify.get<{ Params: FundParams; Querystring: ProfitHistoryQuery }>('/api/assets/:fundCode/history', {
        preHandler: authenticateLedger,
        schema: {
            ...options.schema,
            querystring: { type: 'object', properties: { startDate: date, endDate: date } }
        }
    }, getProfitHistory)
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
 * 按确认净值日还原单只基金的持仓、盈亏和关联交易。
 *
 * @param request 账本身份、基金代码和可选起止日期，含首尾
 * @param reply 日期倒置或没有有效交易时设置错误状态
 * @returns 日期升序的收益明细及历史净值是否待补齐
 * @remarks 只读取当前账本的有效交易，先还原历史再截取区间，保留区间前的成本和收益基准。
 */
async function getProfitHistory(
    request: FastifyRequest<{ Params: FundParams; Querystring: ProfitHistoryQuery }>, reply: FastifyReply
) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return reply.code(503).send(ledgerNotConfigured())
    const { startDate, endDate } = request.query
    if (startDate && endDate && startDate > endDate) {
        return reply.code(400).send(failure('INVALID_REQUEST', '收益查询开始日期不能晚于结束日期'))
    }
    const { fundCode } = request.params
    const active = store.getFundData(request.ledgerUserId, fundCode).trades.filter((trade) => !trade.voided)
    if (!active.length) return reply.code(404).send(failure('FUND_NOT_FOUND', `账本中没有基金 ${fundCode} 的有效交易`))
    const history = calculateProfitHistory(active, store.getNavHistory(fundCode, active[0].date), isHistoryTradingDay)
    const last = history.at(-1)
    const pending = !last || last.date < active[active.length - 1].date
        || (last.shares > 0 && last.date < historyTarget(store)) || history.some((row) => row.dailyProfit === null)
    const rows = history.filter(({ date }) => (!startDate || date >= startDate) && (!endDate || date <= endDate))
    return success<ProfitHistoryResponse>({ status: pending ? 'pending' : 'ready', rows },
        `已查询基金 ${fundCode} 的收益明细，共 ${rows.length} 个净值日`)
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
    const position = describePosition(calculatePosition(active, quote ?? null), store.getFrozenShares(userId), active, store)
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
    const byFund = Map.groupBy(trades, (trade) => trade.fundCode)
    const positions = allPositions.filter((position) => position.shares > 0).map((position) =>
        describePosition(position, frozen, byFund.get(position.fundCode)!, store))

    const summary = summarizeAssets(positions, allPositions)
    if (!positions.length) {
        return success(summary, '已查询账本资产汇总，当前暂无持有基金')
    }
    const { names } = await request.server.getFundCatalog()
    const data: AssetSummaryResponse = { ...summary, positions: positions.map((position) => withDisplayFundName(position, names)) }
    return success(data, `已查询账本资产汇总，共 ${positions.length} 只持有基金`)
}

// 最近两次确认净值足以计算日收益，持仓成本仍从全部有效流水还原。
function describePosition(position: Position, frozen: Map<string, number>, trades: Trade[], store: LedgerStore): PositionResponse {
    const reserved = frozen.get(position.fundCode) ?? 0
    const availableShares = (Math.round(position.shares * 1e6) - Math.round(reserved * 1e6)) / 1e6
    const quotes = store.getNavHistory(position.fundCode, trades[0].date, 2)
    const latest = calculateProfitHistory(trades, quotes, isHistoryTradingDay).at(-1)
    return {
        ...position,
        availableShares,
        unitCost: calculateUnitCost(position.shares, position.cost),
        profitDate: latest?.date ?? null,
        dailyProfit: latest?.dailyProfit ?? null
    }
}

// 汇总持仓市值、成本和已实现盈亏。
function summarizeAssets(positions: PositionResponse[], allPositions: Position[]): AssetSummaryResponse {
    const totalValue = sumMoney(positions.map((position) => position.value))
    const totalCost = sumMoney(positions.map((position) => position.cost))
    const profitDate = positions.map((position) => position.profitDate ?? '').sort().at(-1) || null
    const profits = positions.flatMap((position) =>
        position.profitDate === profitDate && position.dailyProfit !== null ? [position.dailyProfit] : [])

    return {
        positions,
        profitDate,
        updatedCount: profits.length,
        dailyProfit: profits.length ? sumMoney(profits) : null,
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
