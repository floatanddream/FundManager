import fp from 'fastify-plugin'
import { getBeijingDate } from '../funds/trading-calendar.js'
import { syncIndustryReports } from '../funds/industry-sync.js'

const intervalMs = 60_000

/** 在启动、账本交易变更和每日日期切换时同步持仓基金的最新行业报告。 */
export default fp(async (fastify) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let controller: AbortController | undefined
    let running = false
    let closed = false
    let listening = false
    let lastDailySync = getBeijingDate()
    let requested = false
    let onlyMissing = false

    fastify.addHook('onResponse', async (request, reply) => {
        if (!listening || reply.statusCode >= 300 || request.method === 'GET') return
        const route = request.routeOptions.url ?? ''
        if (route === '/api/trades' || route.includes('/api/trades/:id') || route.endsWith('/confirm')) {
            if (!requested) onlyMissing = true
            requested = true
            void runSync()
        }
    })

    fastify.addHook('onListen', async () => {
        listening = true
        requested = true
        void runSync()
        scheduleTick()
    })
    fastify.addHook('preClose', async () => {
        closed = true
        if (timer) clearTimeout(timer)
        controller?.abort(new Error('基金行业报告同步随服务关闭'))
    })

    function scheduleTick(): void {
        if (closed) return
        timer = setTimeout(() => {
            const today = getBeijingDate()
            if (today !== lastDailySync) {
                lastDailySync = today
                requested = true
                onlyMissing = false
            }
            void runSync().finally(scheduleTick)
        }, intervalMs)
    }

    async function runSync(): Promise<void> {
        if (closed || running || !requested) return
        const collectorUrl = process.env.FUND_NAV_COLLECTOR_URL?.trim()
        const userId = process.env.FUND_LEDGER_USER_ID
        const store = fastify.ledgerStore
        if (!collectorUrl || !userId || !store) return

        const syncMissingOnly = onlyMissing
        requested = false
        onlyMissing = false
        running = true
        const currentController = new AbortController()
        controller = currentController
        try {
            const result = await syncIndustryReports({
                store, userId, collectorUrl, signal: currentController.signal, log: fastify.log,
                onlyMissing: syncMissingOnly
            })
            if (!currentController.signal.aborted && (result.updated || result.failed)) {
                fastify.log.info(result, '基金行业报告同步检查完成')
            }
        } catch (error) {
            if (!currentController.signal.aborted) fastify.log.warn({ err: error }, '基金行业报告同步任务失败')
        } finally {
            if (controller === currentController) controller = undefined
            running = false
            if (requested && !closed) void runSync()
        }
    }
})
