import type { TradeResponse } from '@fundmanager/contracts'
import { sendFailure } from '../response.js'
import { requireAccount, trustedAccountRequest } from '../auth/http.js'
import { timingSafeEqual } from 'node:crypto'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { Trade } from './types.js'
import { cashAmountInCents } from './calculations.js'

/** 校验请求身份并绑定当前账本用户。 */
export async function authenticateLedger(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    reply.header('Cache-Control', 'no-store')
    const { authConfig, authStore, ledgerStore } = request.server
    if (authConfig.mode === 'account') {
        if (!trustedAccountRequest(request)) {
            await sendFailure(reply, 403, 'ORIGIN_FORBIDDEN', '账本操作的请求来源不受信任')
            return
        }
        if (!ledgerStore || !authStore) {
            await ledgerNotConfigured(reply)
            return
        }
        await requireAccount(request, reply)
        if (request.account) request.ledgerUserId = request.account.user.id
        return
    }
    const token = process.env.FUND_LEDGER_TOKEN
    const userId = process.env.FUND_LEDGER_USER_ID

    if (!token || !userId) {
        await sendFailure(reply, 503, 'AUTH_NOT_CONFIGURED', '后端尚未配置账本用户或访问令牌')
        return
    }

    const authorization = request.headers.authorization
    const bearerToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : ''

    if (!sameToken(token, bearerToken)) {
        const msg = authorization ? '账本访问令牌无效，请重新连接账本' : '缺少账本访问令牌，请先连接账本'
        await sendFailure(reply, 401, 'INVALID_TOKEN', msg)
        return
    }

    if (!ledgerStore || !authStore) {
        await ledgerNotConfigured(reply)
        return
    }

    if (authStore.isBound(userId)) {
        await sendFailure(reply, 403, 'AUTH_MODE_DISABLED', '账本已绑定账号，请使用账号登录')
        return
    }

    request.ledgerUserId = userId
}

/** 在请求缺少数据库配置时，返回可定位到服务端配置的错误提示。 */
export function ledgerNotConfigured(reply: FastifyReply) {
    return sendFailure(reply, 503, 'LEDGER_NOT_CONFIGURED', '后端尚未配置账本数据库，请设置数据库路径')
}

/** 将内部交易记录转换为 API 返回字段。 */
export function toTradeResponse(trade: Trade): TradeResponse {
    const common = {
        id: trade.id,
        voided: trade.voided ?? false,
        version: trade.version ?? 0,
        fundCode: trade.fundCode,
        fundName: trade.fundName,
        date: trade.date,
        cashAmount: Number(cashAmountInCents(trade)) / 100,
        createdAt: trade.createdAt
    }

    switch (trade.type) {
        case 'cash_dividend':
            return { ...common, type: trade.type, dividendAmount: trade.dividendAmount }
        case 'dividend_reinvestment':
            return {
                ...common,
                type: trade.type,
                shares: trade.shares,
                dividendAmount: trade.dividendAmount
            }
        case 'buy':
        case 'sell':
            return { ...common, type: trade.type, shares: trade.shares, nav: trade.nav, fee: trade.fee }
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
