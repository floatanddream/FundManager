import type { DatabaseSync } from 'node:sqlite'
import type { Allocation, Portfolio } from '../funds/portfolio.js'
import type { IndustryReport } from '@fundmanager/contracts'

/** 由账本存储在同一事务中调用，修订同日明细时保留其他报告期。 */
export function writePortfolio(db: DatabaseSync, code: string, data: Portfolio) {
    const allocation = db.prepare(`INSERT OR REPLACE INTO fund_asset_allocations
        (fund_code, report_date, stock, bond, cash) VALUES (?, ?, ?, ?, ?)`)
    for (const row of data.allocations) allocation.run(code, row.reportDate, row.stock, row.bond, row.cash)

    const insert = db.prepare(`INSERT INTO fund_stock_holdings
        (fund_code, report_date, stock_code, stock_name, weight, full_report) VALUES (?, ?, ?, ?, ?, ?)`)
    const classify = db.prepare(`INSERT OR REPLACE INTO stock_industries
        (stock_code, report_date, industry_name) VALUES (?, ?, ?)`)
    for (const report of data.reports) {
        const date = report.reportDate
        db.prepare('DELETE FROM fund_stock_holdings WHERE fund_code = ? AND report_date = ?').run(code, date)
        for (const stock of report.stocks) {
            insert.run(code, date, stock.code, stock.name, stock.weight, Number(report.full))
            if (stock.industry) classify.run(stock.code, date, stock.industry)
        }
    }
}

/** 读取该基金最近一次资产披露，不与其他报告日的持股拼接。 */
export function readAllocation(db: DatabaseSync, fundCode: string): Allocation | null {
    const row = db.prepare(`SELECT report_date AS reportDate, stock, bond, cash FROM fund_asset_allocations
        WHERE fund_code = ? ORDER BY report_date DESC LIMIT 1`).get(fundCode)
    return row ? { reportDate: String(row.reportDate), stock: Number(row.stock), bond: Number(row.bond), cash: Number(row.cash) } : null
}

/** 在单一报告日按申万二级分组，未匹配的股票仍计入组合分母。 */
export function readStockReport(db: DatabaseSync, fundCode: string, full: boolean): IndustryReport | null {
    const date = db.prepare(`SELECT MAX(report_date) AS day FROM fund_stock_holdings
        WHERE fund_code = ? AND full_report >= ?`).get(fundCode, Number(full))?.day
    if (typeof date !== 'string') return null
    const rows = db.prepare(`
        SELECT industry_name AS name, SUM(weight) AS weight,
            json_group_array(stock_name || ' ' || stock_code ORDER BY weight DESC) AS stocks
        FROM fund_stock_holdings JOIN stock_industries USING (stock_code, report_date)
        WHERE fund_code = ? AND report_date = ? GROUP BY industry_name ORDER BY SUM(weight) DESC
    `).all(fundCode, date)
    const industries = rows.map((row) => ({
        name: String(row.name), weight: Number(row.weight), stocks: JSON.parse(String(row.stocks)) as string[]
    }))
    return { fundCode, reportDate: date, industries }
}
