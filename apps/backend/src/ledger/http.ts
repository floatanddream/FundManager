import { failure } from '../response.js'
import { timingSafeEqual } from 'node:crypto'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { Trade } from './types.js'
import { cashAmountInCents } from './calculations.js'

/** 返回给 Web 客户端的交易字段。 */
export interface TradeResponse {
    id: string;    //交易编号(必填)

    fundCode: string;    //基金代码(必填)

    fundName: string;    //基金名称(必填)

    type: 'buy' | 'sell';    //交易类型(必填)

    date: string;    //交易日期(必填)

    shares: number;    //交易份额(必填)

    nav: number;    //成交净值(必填)

    fee: number;    //手续费(必填)

    cashAmount: number    // 含手续费的实付或实收金额（必填）

    createdAt: string;    //记录创建时间(必填)
}

/** 校验请求身份并绑定当前账本用户。 */
export async function authenticateLedger(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const token = process.env.FUND_LEDGER_TOKEN
    const userId = process.env.FUND_LEDGER_USER_ID

    if (!token || !userId) {
        await reply.code(503).send(failure('AUTH_NOT_CONFIGURED', '后端尚未配置账本用户或访问令牌'))
        return
    }

    const authorization = request.headers.authorization
    const bearerToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : ''

    if (!sameToken(token, bearerToken)) {
        const msg = authorization ? '账本访问令牌无效，请重新连接账本' : '缺少账本访问令牌，请先连接账本'
        await reply.code(401).send(failure('INVALID_TOKEN', msg))
        return
    }

    if (!request.server.ledgerStore) {
        await reply.code(503).send(ledgerNotConfigured())
        return
    }

    request.ledgerUserId = userId
}

/** 在请求缺少数据库配置时，返回可定位到服务端配置的错误提示。 */
export function ledgerNotConfigured() {
    return failure('LEDGER_NOT_CONFIGURED', '后端尚未配置账本数据库，请设置数据库路径')
}

/** 将内部交易记录转换为 API 返回字段。 */
export function toTradeResponse(trade: Trade): TradeResponse {
    return {
        id: trade.id,
        fundCode: trade.fundCode,
        fundName: trade.fundName,
        type: trade.type,
        date: trade.date,
        shares: trade.shares,
        nav: trade.nav,
        fee: trade.fee,
        cashAmount: Number(cashAmountInCents(trade)) / 100,
        createdAt: trade.createdAt
    }
}

/** 为读取结果附加目录名称，保留交易录入时的名称。 */
export function withDisplayFundName<T extends { fundCode: string }>(record: T, names: ReadonlyMap<string, string>) {
    const displayFundName = names.get(record.fundCode)
    return displayFundName ? { ...record, displayFundName } : record
}

// 以固定时间比较方式验证账本访问令牌。
function sameToken(expected: string, actual: string): boolean {
    const expectedBytes = Buffer.from(expected)
    const actualBytes = Buffer.from(actual)

    return expectedBytes.length === actualBytes.length && timingSafeEqual(expectedBytes, actualBytes)
}

declare module 'fastify' {
    interface FastifyRequest {
        ledgerUserId?: string;    //当前请求用户编号(非必填)
    }
}
