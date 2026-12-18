import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { build } from '../helper'

afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.useRealTimers()
})

test('同一基金并发读取合并采集，过期后保留旧档案并按需重试失败的来源', async () => {
    vi.stubEnv('FUND_NAV_COLLECTOR_URL', 'http://collector.test')
    const { fundProfiles, catalogStore } = await build()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-18T00:00:00Z') })
    const code = '011609'
    const details = {
        fundCode: code, fullName: '易方达上证科创板50成份交易型开放式指数证券投资基金联接基金',
        company: '易方达基金', managers: ['林伟斌', '成曦'], establishedOn: '2021-03-01',
        netAssetsYi: 125.55, reportDate: '2026-09-30', benchmark: '科创50指数收益率×95%+税后活期利率×5%',
    }
    let offline = false
    const fetch = vi.fn(async (url: URL) => {
        if (url.pathname.endsWith('/status')) {
            return Response.json({ fundCode: code, tradingStatus: ['开放申购', '开放赎回'], riskLabel: '中高风险' })
        }
        return offline ? new Response(null, { status: 503 }) : Response.json(details)
    })
    vi.stubGlobal('fetch', fetch)
    const get = () => fundProfiles.get(code)
    const [first, second] = await Promise.all([get(), get()])
    assert.deepEqual(first, second)
    assert.deepEqual(first.details.managers, details.managers)
    assert.equal(first.status.riskLabel, '中高风险')
    await get()
    assert.equal(fetch.mock.calls.length, 2)

    vi.advanceTimersByTime(24 * 60 * 60_000)
    offline = true
    assert.equal((await get()).details.netAssetsYi, 125.55)
    await vi.waitFor(() => assert.equal(catalogStore.getState('profile:' + code).retryCount, 1))
    await get()
    assert.equal(fetch.mock.calls.length, 4)

    offline = false
    vi.advanceTimersByTime(5 * 60_000)
    await get()
    await vi.waitFor(() => assert.equal(catalogStore.getState('profile:' + code).retryCount, 0))
    assert.equal(fetch.mock.calls.length, 5)
})
