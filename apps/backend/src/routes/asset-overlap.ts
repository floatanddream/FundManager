import type { AssetOverlapQuery } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { calculateOverlap, type OverlapInput } from '../ledger/asset-overlap.js'
import { calculatePositions } from '../ledger/calculations.js'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import type { OverlapReport } from '../ledger/store.js'
import type { Position } from '../ledger/types.js'
import { responseSchema, success } from '../response.js'

interface OverlapRequest {
    Querystring: AssetOverlapQuery    //持仓披露范围(必填)
}

const view = { type: 'string', enum: ['full', 'latest'] }
const string = { type: 'string' }
const nullableString = { type: ['string', 'null'] }
const number = { type: 'number' }
const count = { type: 'integer' }
const fund = { fundCode: string, fundName: string }
const estimate = { weight: number, estimatedValue: number }
const contributions = { ...fund, ...estimate, reportDate: string, stockWeight: number }
const stocks = {
    ...estimate, market: { type: 'string', enum: ['CN'] }, stockCode: string, stockName: string,
    industry: nullableString, fundCount: count,
    contributions: { type: 'array', items: { type: 'object', required: Object.keys(contributions), properties: contributions } }
}
const funds = {
    ...fund, marketValue: number, portfolioWeight: number, reportDate: nullableString,
    scope: { type: 'string', enum: ['full', 'partial', 'missing', 'noStocks'] },
    disclosedStockCount: count, unmatchedStockCount: count, unclassifiedStockCount: count,
    unmatchedReasons: {
        type: 'array',
        items: {
            type: 'object', required: ['reason', 'count'],
            properties: { reason: { type: 'string', enum: ['unknownMarket', 'invalidCode', 'missingFundType'] }, count }
        }
    },
    isFeeder: { type: 'boolean' }
}
const properties = {
    view, totalValue: number, fundCount: count, comparableFundCount: count, overlapCount: count,
    mixedReportDates: { type: 'boolean' },
    funds: { type: 'array', items: { type: 'object', required: Object.keys(funds), properties: funds } },
    stocks: { type: 'array', items: { type: 'object', required: Object.keys(stocks), properties: stocks } }
}

/** 复用资产页的账本权限，按每只基金自己的报告日期比对。 */
const assetOverlap: FastifyPluginAsync = async (fastify) => {
    fastify.get<OverlapRequest>('/api/assets/overlap', {
        preHandler: authenticateLedger,
        schema: {
            querystring: { type: 'object', propertyNames: { enum: ['view'] }, properties: { view } },
            response: { 200: responseSchema({ type: 'object', required: Object.keys(properties), properties }) }
        }
    }, getAssetOverlap)
}

// 旧报告可能默认标记为境内，结合本地基金目录核实，保留未匹配行用于披露提示。
function prepareFund(position: Position, data?: OverlapReport): OverlapInput {
    const fundName = data?.fundName ?? position.fundName
    const report = data?.report
    const allocation = data?.allocation
    const noStocks = allocation?.stock === 0 && !allocation.depositaryReceipts
    return {
        fundCode: position.fundCode,
        fundName,
        fundType: data?.fundType ?? null,
        marketValue: position.value,
        isFeeder: fundName.includes('联接'),
        reportDate: report?.reportDate ?? (noStocks ? allocation.reportDate : null),
        scope: report ? (report.full ? 'full' : 'partial') : (noStocks ? 'noStocks' : 'missing'),
        stocks: report?.stocks ?? []
    }
}

/**
 * 查询当前持有基金直接披露的共同股票和各基金的市值贡献。
 *
 * @param request 提供认证身份及报告范围，默认取各基金最近完整持仓
 * @param reply 账本未配置时返回服务不可用
 * @returns 组合市值、基金披露情况及按权重降序排列的重叠股票
 * @remarks 仅查询认证账本和本地公开披露，不触发采集或写入。
 */
async function getAssetOverlap(request: FastifyRequest<OverlapRequest>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    if (!store || !request.ledgerUserId) return ledgerNotConfigured(reply)
    const range = request.query.view ?? 'full'
    const { trades, quotes } = store.getLedgerData(request.ledgerUserId)
    const held = calculatePositions(trades, quotes).filter(position => position.shares > 0)
    const reports = store.getOverlapReports(held.map(position => position.fundCode), range)
    const data = calculateOverlap(range, held.map(position => prepareFund(position, reports.get(position.fundCode))))
    if (!held.length) return success(data, '当前账本暂无持有基金')
    if (data.comparableFundCount < 2) return success(data, '可比持仓不足两只基金，暂无法判断股票重叠')
    return success(data, `已比较 ${data.comparableFundCount} 只基金的直接披露持股，发现 ${data.overlapCount} 只重叠股票`)
}

export default assetOverlap
