import type { FastifyInstance } from 'fastify'
import type { FundPortfolioResponse } from '@fundmanager/contracts'
import { fetchPortfolio } from './portfolio.js'
import { getBeijingDate } from './trading-calendar.js'

interface SyncState {
    day: string    //上次发起同步的北京日期(必填)

    overseas: boolean    //目录补齐市场信息后允许重新匹配行业(必填)

    failed: boolean    //上次同步是否失败或仅部分完成(必填)

    task?: Promise<void>    //同一基金共用的采集请求(非必填)

    timer?: NodeJS.Timeout    //下一次重试(非必填)
}

const delays = [60_000, 180_000]

/** 详情与持仓共用每日检查记录。只缓存同步状态，每次查询均从本地读取已落库的公开报告。 */
export function createPortfolioSync(app: FastifyInstance) {
    const states = new Map<string, SyncState>()
    const controller = new AbortController()
    const { signal } = controller

    function refresh(code: string, attempt = 0): Promise<void> | undefined {
        const store = app.ledgerStore
        const url = process.env.FUND_NAV_COLLECTOR_URL?.trim()
        if (signal.aborted || !store || !url) return
        const day = getBeijingDate()
        const prior = states.get(code)
        if (prior?.task) return prior.task
        const fund = app.catalogStore?.getFund(code)
        const overseas = !fund?.fundType || /QDII|海外|境外/i.test(fund.fundType + fund.fundName)
        if (!attempt && prior?.day === day && prior.overseas === overseas) return
        clearTimeout(prior?.timer)
        const state: SyncState = { day, overseas, failed: prior?.failed ?? false }
        states.set(code, state)
        state.task = fetchPortfolio(url, code, signal, overseas).then((data) => {
            if (signal.aborted) return
            if (data.allocations.length) store.savePortfolio(code, data)
            else if (store.getPortfolio(code).allocations.length) throw new Error('披露源意外返回空报告')
            if (data.retryHoldings || data.retryIndustries) throw new Error('部分持仓或行业分类尚未采集完成')
            state.failed = false
        }).catch((error: unknown) => {
            if (signal.aborted) return
            state.failed = true
            const delay = delays[attempt]
            app.log.warn({ err: error, fundCode: code, retryAfterMs: delay }, '基金持仓同步未完成，保留已有披露')
            if (delay) {
                state.timer = setTimeout(() => { void refresh(code, attempt + 1) }, delay)
                state.timer.unref()
            }
        }).finally(() => { state.task = undefined })
        return state.task
    }

    function read(fundCode: string): FundPortfolioResponse {
        void refresh(fundCode)
        const state = states.get(fundCode)
        const { allocations, reports } = app.ledgerStore!.getPortfolio(fundCode)
        const refreshing = Boolean(state?.task)
        const unavailable = !state || state.failed
        const status = allocations.length ? (unavailable ? 'partial' : 'ready')
            : refreshing ? 'pending' : unavailable ? 'unavailable' : 'empty'
        return { fundCode, allocations, reports, refreshing, status }
    }

    async function close() {
        controller.abort()
        for (const state of states.values()) clearTimeout(state.timer)
        await Promise.all(Array.from(states.values(), (state) => state.task))
        states.clear()
    }

    return { refresh: (code: string) => refresh(code), read, close }
}
