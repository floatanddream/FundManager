import fp from 'fastify-plugin'

const catalogUrl = 'https://fund.eastmoney.com/js/fundcode_search.js'
const catalogLifetime = 60 * 60 * 1000

// 天天基金将目录包装为变量赋值，只解析其中的 JSON 数组。
async function fetchCatalog(): Promise<Map<string, string>> {
    const response = await fetch(catalogUrl, {
        headers: { Referer: 'https://fund.eastmoney.com/' },
        signal: AbortSignal.timeout(4500)
    })
    if (!response.ok) {
        throw new Error(`基金目录请求失败，HTTP ${response.status}`)
    }

    const json = (await response.text()).match(/^\s*var\s+r\s*=\s*(\[[\s\S]*\])\s*;?\s*$/)?.[1]
    const rows: unknown = json ? JSON.parse(json) : null
    if (!Array.isArray(rows)) {
        throw new Error('基金目录格式无效')
    }

    const names = new Map<string, string>()
    for (const row of rows) {
        if (Array.isArray(row) && typeof row[0] === 'string' && typeof row[2] === 'string' && row[2].trim()) {
            names.set(row[0], row[2].trim())
        }
    }
    if (!names.size) {
        throw new Error('基金目录为空')
    }
    return names
}

interface FundCatalog {
    names: ReadonlyMap<string, string>;    //最近一次读取的目录(必填)

    available: boolean;    //目录是否在缓存有效期内(必填)
}

/** 优先从本地市场目录读取，尚未入库时合并短期内的上游查询。 */
export default fp(async (fastify) => {
    let names = new Map<string, string>()
    let expiresAt = 0
    let retryAfter = 0
    let pending: Promise<void> | undefined

    fastify.decorate('getFundCatalog', async () => {
        const localNames = fastify.catalogStore?.getNames()
        if (localNames?.size) {
            return { names: localNames, available: true }
        }
        if (Date.now() >= expiresAt && Date.now() >= retryAfter) {
            pending ??= fetchCatalog().then((catalog) => {
                names = catalog
                expiresAt = Date.now() + catalogLifetime
            }).catch((error: unknown) => {
                fastify.log.warn({ err: error }, '基金目录暂时无法更新')
                retryAfter = Date.now() + 30_000
            }).finally(() => {
                pending = undefined
            })
            await pending
        }

        return { names, available: Date.now() < expiresAt }
    })
})

declare module 'fastify' {
    interface FastifyInstance {
        getFundCatalog(): Promise<FundCatalog>
    }
}
