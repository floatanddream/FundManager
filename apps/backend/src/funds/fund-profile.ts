import type { FastifyBaseLogger } from 'fastify'
import type { CatalogStore } from './catalog-types.js'
import type { createProfileStore, FundProfile, ProfileDetails, ProfileStatus } from './fund-profile-store.js'
import { getBeijingDate, isCalendarDate } from './trading-calendar.js'

const lifetime = 24 * 60 * 60_000
const retryMinutes = [5, 15, 30, 60]
type Part = 'profile' | 'profile/status'

function text(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0
}

function validList(value: unknown): value is string[] | null {
    return value === null || (Array.isArray(value) && value.length > 0 && value.every(text))
}

function validDate(value: unknown): value is string | null {
    return value === null || (text(value) && isCalendarDate(value) && value <= getBeijingDate())
}

async function collect(base: string, code: string, part: Part, signal: AbortSignal): Promise<ProfileDetails | ProfileStatus> {
    const url = new URL('/v1/funds/' + code + '/' + part, base)
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) })
    if (!response.ok) throw new Error(`基金资料采集返回 HTTP ${response.status}`)
    const body: unknown = await response.json()
    if (!body || typeof body !== 'object' || !('fundCode' in body) || body.fundCode !== code) {
        throw new Error('采集返回的基金代码不匹配')
    }
    const data = body as Record<string, unknown>
    if (part === 'profile/status') {
        const { riskLabel, tradingStatus } = data
        if (!(riskLabel === null || text(riskLabel)) || !validList(tradingStatus) || (!riskLabel && !tradingStatus)) {
            throw new Error('基金风险与交易状态无效')
        }
        return { riskLabel, tradingStatus }
    }
    const { fullName, company, managers, establishedOn, netAssetsYi, reportDate, benchmark } = data
    if (!text(fullName) || !(company === null || text(company)) || !validList(managers)
        || !validDate(establishedOn) || !validDate(reportDate) || !(benchmark === null || text(benchmark))
        || !(netAssetsYi === null || (typeof netAssetsYi === 'number' && Number.isFinite(netAssetsYi) && netAssetsYi >= 0))
        || (reportDate === null) !== (netAssetsYi === null)) {
        throw new Error('基金基础档案字段无效')
    }
    return { fullName, company, managers, establishedOn, netAssetsYi, reportDate, benchmark }
}

/**
 * 每个应用独立合并同一基金的并发采集。首次读取等待缺失部分，已有资料过期时立即返回旧值。
 * @param store 公共档案存储
 * @param catalog 共享同步状态存储，重启后继续遵守重试时间
 * @param log 采集失败日志
 * @returns 按需读取方法与关闭时的取消方法
 */
export function createProfileService(store: ReturnType<typeof createProfileStore>, catalog: CatalogStore, log: FastifyBaseLogger) {
    const pending = new Map<string, Promise<void>>()
    const controller = new AbortController()
    const { signal } = controller

    async function refresh(base: string, code: string, part: Part, updatedAt: string | null): Promise<void> {
        if (updatedAt && Date.now() - Date.parse(updatedAt) < lifetime) return
        const taskKey = part + ':' + code
        const running = pending.get(taskKey)
        if (running) return running
        const previous = catalog.getState(taskKey)
        if (previous?.nextRetryAt && Date.parse(previous.nextRetryAt) > Date.now()) return
        const lastAttemptAt = new Date().toISOString()
        const task = collect(base, code, part, signal).then((data) => {
            if (signal.aborted) return
            const lastSuccessAt = new Date().toISOString()
            store.save(code, data, lastSuccessAt)
            catalog.saveState({ taskKey, lastAttemptAt, lastSuccessAt, retryCount: 0, lastError: null, nextRetryAt: null })
        }).catch((error: unknown) => {
            if (signal.aborted) return
            const retryCount = (previous?.retryCount ?? 0) + 1
            const minutes = retryMinutes[Math.min(retryCount, retryMinutes.length) - 1]
            const nextRetryAt = new Date(Date.now() + minutes * 60_000).toISOString()
            const lastError = error instanceof Error ? error.message : '基金资料采集失败'
            catalog.saveState({ taskKey, lastAttemptAt, lastSuccessAt: updatedAt, retryCount, nextRetryAt, lastError })
            log.warn({ taskKey, lastError, nextRetryAt }, '基金资料更新失败，保留已有资料')
        }).finally(() => pending.delete(taskKey))
        pending.set(taskKey, task)
        return task
    }

    return {
        getCached(code: string): FundProfile {
            return store.get(code)
        },

        isRefreshing(code: string): boolean {
            return pending.has('profile:' + code) || pending.has('profile/status:' + code)
        },

        // 仅首次缺少成立日期时等待档案，不依赖交易状态请求。
        async getEstablishedOn(code: string): Promise<string | null> {
            const current = store.get(code)
            const base = process.env.FUND_NAV_COLLECTOR_URL?.trim()
            if (current.details || !base || signal.aborted) return current.details?.establishedOn ?? null
            await refresh(base, code, 'profile', current.profileUpdatedAt)
            return store.get(code).details?.establishedOn ?? null
        },

        async get(code: string): Promise<FundProfile> {
            if (!/^\d{6}$/.test(code)) throw new Error('基金代码须为六位数字')
            const current = store.get(code)
            const base = process.env.FUND_NAV_COLLECTOR_URL?.trim()
            if (!base || signal.aborted) return current
            const tasks = [
                refresh(base, code, 'profile', current.profileUpdatedAt),
                refresh(base, code, 'profile/status', current.statusUpdatedAt),
            ]
            const complete = Promise.all(tasks)
            if (current.details || current.status) {
                void complete.catch((err) => log.warn({ err }, '基金资料后台更新失败'))
                return current
            }
            await complete
            return store.get(code)
        },

        async close() {
            controller.abort()
            await Promise.allSettled(pending.values())
        },
    }
}
