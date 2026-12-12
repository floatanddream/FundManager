import type { ProfitTrendQuery, ProfitTrendResponse } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { historyTarget, isHistoryTradingDay, knownTradingDay } from '../funds/nav-history.js'
import { getBeijingDate } from '../funds/trading-calendar.js'
import { calculateIntradayValuation, calculatePosition } from '../ledger/calculations.js'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { calculateProfitHistory, hasTradingGap } from '../ledger/profit-history.js'
import { calculateHistoricalTrend, resolveTrendRange } from '../ledger/profit-trend.js'
import type { LedgerStore } from '../ledger/store.js'
import type { Trade } from '../ledger/types.js'
import { sendFailure, success } from '../response.js'

interface TrendRequest {
    Params: { fundCode: string };    //当前基金代码(必填)

    Querystring: ProfitTrendQuery;    //查询范围和粒度，未指定时由校验器填入默认值(必填)
}

/** 走势查询沿用资产详情的账本认证，默认显示建仓以来的逐日数据。 */
const assetTrend: FastifyPluginAsync = async (fastify) => {
    fastify.get<TrendRequest>('/api/assets/:fundCode/trend', {
        preHandler: authenticateLedger,
        schema: {
            params: {
                type: 'object',
                required: ['fundCode'],
                properties: { fundCode: { type: 'string', pattern: '^[0-9A-Za-z]{1,20}$' } }
            },
            querystring: {
                type: 'object',
                properties: {
                    period: { type: 'string', enum: ['today', '1w', '1m', '3m', '1y', 'all', 'custom'], default: 'all' },
                    startDate: { type: 'string', format: 'date' },
                    endDate: { type: 'string', format: 'date' },
                    interval: { type: 'string', enum: ['day', 'week', 'month', 'year'], default: 'day' }
                }
            }
        }
    }, getAssetTrend)
}

/**
 * 查询指定基金的个人累计盈亏曲线及区间收益，今日优先展示已确认的结果。
 *
 * @param request 账本身份、基金代码、查看范围和取点粒度
 * @param reply 未配置账本或没有有效交易时设置错误状态
 * @returns 持有以来确认盈亏、区间收益和按时间升序排列的确认或估算点
 * @remarks 仅使用当前账本的有效流水和本地行情，不写入估算收益，不触发采集。
 */
async function getAssetTrend(request: FastifyRequest<TrendRequest>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return ledgerNotConfigured(reply)
    const { fundCode } = request.params
    const today = getBeijingDate()
    const range = resolveTrendRange(request.query, today)
    if (!range) return sendFailure(reply, 400, 'INVALID_REQUEST', '请选择起止日期，开始日不能晚于结束日，结束日不能晚于今天')
    const trades = store.getFundData(request.ledgerUserId, fundCode).trades.filter((trade) => !trade.voided && trade.date <= today)
    if (!trades.length) {
        return sendFailure(reply, 404, 'FUND_NOT_FOUND', `账本中没有基金 ${fundCode} 的有效交易`)
    }
    const query = request.query
    const quotes = store.getNavHistory(fundCode, trades[0].date, query.period === 'today' ? 2 : undefined)
    const rows = calculateProfitHistory(trades, quotes, isHistoryTradingDay)
    const trend = calculateHistoricalTrend(fundCode, rows, query, today)
    const latest = rows.at(-1)
    if (query.period === 'today') {
        trend.interval = 'day'
        if (latest?.date === today) {
            trend.isTradingDay = true
        } else {
            addIntradayPoints(trend, store, trades, today, latest?.date)
        }
    } else if (range.end < today) {
        const last = trend.points.at(-1)
        if (last && last.date < range.end && (trades.some((trade) => trade.date > last.date && trade.date <= range.end)
            || (last.shares > 0 && (isHistoryTradingDay(range.end) || hasTradingGap(last.date, range.end, isHistoryTradingDay, false))))) {
            trend.status = 'pending'
        }
    } else if (latest && (latest.date < trades[trades.length - 1].date
        || (latest.shares > 0 && latest.date < historyTarget(store)))) {
        trend.status = 'pending'
    }
    return success(trend, `已查询基金 ${fundCode} 的盈亏走势，共 ${trend.points.length} 个数据点`)
}

// 账本只记录确认日期，同日各估值点沿用当日已确认份额，避免把补录时间当作成交时间。
function addIntradayPoints(
    trend: ProfitTrendResponse, store: LedgerStore, trades: Trade[], today: string, previousDate?: string
) {
    trend.isTradingDay = knownTradingDay(today)
    if (trend.isTradingDay === false) return
    const estimates = store.listIntradayEstimates(trend.fundCode, today)
    if (!estimates.length) return
    const position = calculatePosition(trades, null)
    if (position.shares <= 0) return
    const missing = hasTradingGap(previousDate ?? trades[0].date, today, isHistoryTradingDay, !previousDate)
    const baseCents = Math.round((trend.totalProfit ?? 0) * 100)
    trend.source = 'estimated'
    trend.isTradingDay = true
    trend.status = missing ? 'pending' : 'ready'
    trend.points = estimates.map(({ estimatedAt, nav }) => {
        const { value, holdingProfit } = calculateIntradayValuation(position, nav)
        const totalCents = Math.round(holdingProfit * 100) + Math.round(position.realizedProfit * 100)
        return {
            date: today,
            estimatedAt,
            nav,
            value,
            shares: position.shares,
            totalProfit: totalCents / 100,
            dailyProfit: missing ? null : (totalCents - baseCents) / 100
        }
    })
    trend.periodProfit = trend.points.at(-1)?.dailyProfit ?? null
}

export default assetTrend
