import type { FundListQuery } from '@fundmanager/contracts'

type Search = FundListQuery & Required<Pick<FundListQuery, 'page' | 'pageSize' | 'sortBy' | 'order'>>

/** 页面和 API 使用同一种多选参数格式，省略默认值以缩短分享地址。 */
export function fundQueryString(query: FundListQuery) {
    const params = new URLSearchParams()
    if (query.keyword?.trim()) params.set('keyword', query.keyword.trim())
    for (const key of ['types', 'industries', 'concepts'] as const) {
        for (const value of query[key] ?? []) params.append(key, value)
    }
    if (query.heldOnly) params.set('heldOnly', 'true')
    if (query.sortBy && query.sortBy !== 'fundCode') params.set('sortBy', query.sortBy)
    if (query.order === 'desc') params.set('order', 'desc')
    if (query.page && query.page > 1) params.set('page', String(query.page))
    if (query.pageSize && query.pageSize !== 20) params.set('pageSize', String(query.pageSize))
    const value = params.toString()
    return value ? '?' + value : ''
}

/** 地址缺少排序或分页选项时，与接口使用相同的默认值。 */
export function parseFundSearch(hash: string): Search {
    const params = new URLSearchParams(hash.split('?')[1])
    const sort = params.get('sortBy')
    const page = Number(params.get('page'))
    const size = Number(params.get('pageSize'))
    return {
        keyword: params.get('keyword') ?? '',
        types: params.getAll('types').filter(Boolean),
        industries: params.getAll('industries').filter(Boolean),
        concepts: params.getAll('concepts').filter(Boolean),
        heldOnly: params.get('heldOnly') === 'true',
        sortBy: sort === 'nav' || sort === 'dailyChangePercent' ? sort : 'fundCode',
        order: params.get('order') === 'desc' ? 'desc' : 'asc',
        page: Number.isSafeInteger(page) && page > 0 ? page : 1,
        pageSize: size === 50 || size === 100 ? size : 20,
    }
}
