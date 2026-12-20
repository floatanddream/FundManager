import { collectEtfs, collectFunds, collectQuotes, collectTagFunds, collectTags } from './catalog-collector.js'
import type { CatalogStore } from './catalog-types.js'

/**
 * 每次同步只更新一个公共数据来源。网络请求结束后再开启存储事务，避免等待上游时占用账本写锁。
 *
 * @param taskKey 目录、行情来源或单个标签的调度键
 * @param store 公共市场存储
 * @param collectorUrl 采集服务地址
 * @param signal 关闭应用时中止请求和后续写入
 * @returns 本轮实际变更行数
 */
export async function syncMarketTask(
    taskKey: string, store: CatalogStore, collectorUrl: string, signal: AbortSignal
): Promise<number> {
    signal.throwIfAborted()
    if (taskKey === 'etfs') {
        const items = await collectEtfs(collectorUrl, signal)
        signal.throwIfAborted()
        return store.replaceEtfs(items)
    }
    if (taskKey === 'funds') {
        const funds = await collectFunds(collectorUrl, signal)
        return store.upsertFunds(funds, signal)
    }
    if (taskKey === 'tags') {
        const tags = await collectTags(collectorUrl, signal)
        signal.throwIfAborted()
        return store.upsertTags(tags)
    }
    if (taskKey.startsWith('tag:')) {
        const tagCode = taskKey.slice(4)
        const codes = await collectTagFunds(collectorUrl, tagCode, signal)
        signal.throwIfAborted()
        return store.replaceTagFunds(tagCode, codes)
    }
    const source = taskKey.startsWith('quotes:') ? taskKey.slice(7) : ''
    if (source !== 'open' && source !== 'exchange' && source !== 'ranking') {
        throw new Error(`未识别的市场同步任务 ${taskKey}`)
    }
    const quotes = await collectQuotes(collectorUrl, source, signal)
    return store.upsertQuotes(quotes, signal)
}
