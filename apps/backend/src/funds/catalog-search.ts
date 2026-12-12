import type { DatabaseSync } from 'node:sqlite'
import type { FundListItem, FundListQuery, FundListResponse } from '@fundmanager/contracts'

const columns = {
    fundCode: 'f.fund_code',
    nav: 'q.unit_nav',
    dailyChangePercent: 'q.daily_change_percent'
}

/**
 * 在本地目录中分页，按真实净值日期保留行情缺失的基金。
 * @param database 由数据库插件管理的连接
 * @param query 路由校验后的筛选与排序条件
 * @param held 当前账本仍有份额的基金代码
 * @returns 与分页使用相同筛选条件的总数和本页数据
 */
export function searchFunds(database: DatabaseSync, query: FundListQuery, held: ReadonlySet<string>): FundListResponse {
    const { page = 1, pageSize = 20, sortBy = 'fundCode' } = query
    const conditions: string[] = []
    const values: string[] = []
    const keyword = query.keyword?.trim()
    if (keyword) {
        conditions.push(`(instr(f.fund_code, ?) OR instr(lower(f.fund_name), ?)
            OR instr(lower(f.pinyin), ?) OR instr(lower(f.pinyin_abbr), ?))`)
        values.push(...Array<string>(4).fill(keyword.toLowerCase()))
    }
    if (query.types?.length) {
        conditions.push("coalesce(f.fund_type, '未分类') IN (SELECT value FROM json_each(?))")
        values.push(JSON.stringify(query.types))
    }
    for (const [category, codes] of [['industry', query.industries], ['concept', query.concepts]] as const) {
        if (!codes?.length) continue
        conditions.push(`f.fund_code IN (
            SELECT r.fund_code FROM fund_tag_relations r JOIN fund_tags t ON r.tag_code = t.tag_code
            WHERE t.category = ? AND t.tag_code IN (SELECT value FROM json_each(?))
        )`)
        values.push(category, JSON.stringify(codes))
    }
    if (query.heldOnly) {
        conditions.push('f.fund_code IN (SELECT value FROM json_each(?))')
        values.push(JSON.stringify([...held]))
    }
    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''
    const count = database.prepare('SELECT count(*) AS total FROM funds f ' + where).get(...values)
    const column = columns[sortBy]
    const direction = query.order === 'desc' ? 'DESC' : 'ASC'
    const order = sortBy === 'fundCode' ? 'f.fund_code ' + direction
        : `${column} IS NULL, ${column} ${direction}, f.fund_code`
    const rows = database.prepare(`
        SELECT f.fund_code AS fundCode, f.fund_name AS fundName, coalesce(f.fund_type, '未分类') AS fundType,
            q.unit_nav AS nav, q.nav_date AS navDate, q.daily_change_percent AS dailyChangePercent
        FROM funds f LEFT JOIN fund_latest_quotes q ON f.fund_code = q.fund_code
        ${where} ORDER BY ${order} LIMIT ? OFFSET ?
    `).all(...values, pageSize, (page - 1) * pageSize) as Omit<FundListItem, 'isHeld'>[]
    const items = rows.map((row) => ({ ...row, isHeld: held.has(row.fundCode) }))
    return { items, total: Number(count?.total), page, pageSize }
}
