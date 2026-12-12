import assert from 'node:assert/strict'
import { test } from 'vitest'
import type { CatalogFund, CatalogStore } from '../../src/funds/catalog-types.js'
import { build } from '../helper.js'

test('目录名称增量更新后失效缓存，未变化的数据保持幂等', async () => {
    const app = await build()
    const store: CatalogStore = app.catalogStore
    const fund: CatalogFund = {
        fundCode: '001577',
        fundName: '嘉实低价策略股票',
        fundType: '股票型',
        pinyin: null,
        pinyinAbbr: 'JSDJCLGP'
    }

    assert.equal(await store.upsertFunds([fund]), 1)
    const names = store.getNames()
    assert.equal(names.get(fund.fundCode), fund.fundName)
    assert.equal(store.getNames(), names)
    assert.equal(await store.upsertFunds([fund]), 0)
    assert.equal(store.getNames(), names)

    assert.equal(await store.upsertFunds([{ ...fund, fundName: '嘉实低价策略' }]), 1)
    assert.notEqual(store.getNames(), names)
    assert.equal(store.getNames().get(fund.fundCode), '嘉实低价策略')
})

test('行情同日保留主源优先级和有用字段，标签未知代码可保存且空结果不清除', async () => {
    const app = await build()
    const store: CatalogStore = app.catalogStore
    const quote = {
        fundCode: '999999',
        navDate: '2026-12-11',
        nav: 1.25,
        cumulativeNav: null,
        dailyChangePercent: null,
        source: 'open' as const
    }

    assert.equal(await store.upsertQuotes([quote]), 1)
    assert.equal(await store.upsertQuotes([{
        ...quote, nav: 9.99, cumulativeNav: 1.3, dailyChangePercent: 2.5, source: 'ranking'
    }]), 1)
    assert.deepEqual({ ...store.getQuote('999999') }, {
        ...quote,
        cumulativeNav: 1.3,
        dailyChangePercent: 2.5
    })
    assert.equal(await store.upsertQuotes([{ ...quote, navDate: '2026-12-10', nav: 0.5 }]), 0)

    const tag = { tagCode: 'BK000054', tagName: '半导体', category: 'industry' as const }
    assert.equal(store.upsertTags([tag]), 1)
    assert.equal(store.replaceTagFunds(tag.tagCode, ['999999']), 1)
    assert.equal(store.replaceTagFunds(tag.tagCode, []), 0)
    assert.deepEqual(store.listTagFunds(tag.tagCode), ['999999'])
    assert.deepEqual(store.listTags().map((row) => ({ ...row })), [tag])

    store.saveState({
        taskKey: 'funds',
        lastSuccessAt: null,
        lastAttemptAt: '2026-12-12T00:00:00.000Z',
        retryCount: 1,
        nextRetryAt: '2026-12-12T00:01:00.000Z',
        lastError: '上游暂不可用'
    })
    assert.deepEqual({ ...store.getState('funds') }, {
        taskKey: 'funds',
        lastSuccessAt: null,
        lastAttemptAt: '2026-12-12T00:00:00.000Z',
        retryCount: 1,
        nextRetryAt: '2026-12-12T00:01:00.000Z',
        lastError: '上游暂不可用'
    })
})
