import type { DatabaseSync } from 'node:sqlite'
import type { Allocation, Portfolio } from '../funds/portfolio.js'
import type { IndustryReport } from '@fundmanager/contracts'

/** 由账本存储在同一事务中调用，修订同日明细时保留其他报告期。 */
export function writePortfolio(db: DatabaseSync, code: string, data: Portfolio) {
    const allocation = db.prepare(`INSERT INTO fund_asset_allocations
        (fund_code, report_date, stock, bond, cash, depositary_receipts) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(fund_code, report_date) DO UPDATE SET
            stock = COALESCE(excluded.stock, stock), bond = COALESCE(excluded.bond, bond),
            cash = COALESCE(excluded.cash, cash), depositary_receipts = COALESCE(excluded.depositary_receipts, depositary_receipts)`)
    for (const row of data.allocations) {
        allocation.run(code, row.reportDate, row.stock, row.bond, row.cash, row.depositaryReceipts ?? null)
    }

    const complete = db.prepare(`SELECT 1 FROM fund_stock_holdings
        WHERE fund_code = ? AND report_date = ? AND full_report = 1 LIMIT 1`)
    const clear = db.prepare('DELETE FROM fund_stock_holdings WHERE fund_code = ? AND report_date = ?')
    const insert = db.prepare(`INSERT INTO fund_stock_holdings
        (fund_code, report_date, stock_code, stock_name, weight, full_report, market) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    const classify = db.prepare(`INSERT OR REPLACE INTO stock_industries
        (stock_code, report_date, industry_name) VALUES (?, ?, ?)`)
    for (const report of data.reports) {
        const date = report.reportDate
        // 同期补采只拿到前十时，不能覆盖已经核对的完整持仓。
        const replace = report.full || !complete.get(code, date)
        if (replace) clear.run(code, date)
        for (const stock of report.stocks) {
            const market = stock.market ?? 'CN'
            if (replace) insert.run(code, date, stock.code, stock.name, stock.weight, Number(report.full), market)
            if (market === 'CN' && stock.industry) classify.run(stock.code, date, stock.industry)
        }
    }
}

/** 读取该基金最近一次资产披露，不与其他报告日的持股拼接。 */
export function readAllocation(db: DatabaseSync, fundCode: string): Allocation | null {
    const row = db.prepare(`SELECT report_date AS reportDate, stock, bond, cash FROM fund_asset_allocations
        WHERE fund_code = ? AND stock IS NOT NULL AND bond IS NOT NULL AND cash IS NOT NULL
        ORDER BY report_date DESC LIMIT 1`).get(fundCode)
    return row ? { reportDate: String(row.reportDate), stock: Number(row.stock), bond: Number(row.bond), cash: Number(row.cash) } : null
}

/** 读取基金最近十二期资产配置和同期披露持仓。 */
export function readPortfolio(db: DatabaseSync, fundCode: string): Portfolio {
    const allocations = db.prepare(`SELECT report_date AS reportDate, stock, bond, cash, depositary_receipts AS depositaryReceipts
        FROM fund_asset_allocations WHERE fund_code = ? ORDER BY report_date DESC LIMIT 12`).all(fundCode)
        .map((row) => ({
            reportDate: String(row.reportDate),
            stock: row.stock == null ? null : Number(row.stock),
            bond: row.bond == null ? null : Number(row.bond),
            cash: row.cash == null ? null : Number(row.cash),
            ...(row.depositaryReceipts == null ? {} : { depositaryReceipts: Number(row.depositaryReceipts) }),
        }))
    const reports = db.prepare(`SELECT h.report_date AS reportDate, MAX(h.full_report) AS full FROM fund_stock_holdings h
        WHERE fund_code = ? AND h.report_date IN (SELECT report_date FROM fund_asset_allocations
            WHERE fund_code = ? ORDER BY report_date DESC LIMIT 12)
        GROUP BY h.report_date ORDER BY h.report_date DESC`).all(fundCode, fundCode)
    const holdings = db.prepare(`SELECT stock_code AS code, stock_name AS name, weight, market,
        CASE WHEN market = 'CN' THEN (SELECT industry_name FROM stock_industries
            WHERE stock_code = fund_stock_holdings.stock_code AND report_date = fund_stock_holdings.report_date)
        ELSE NULL END AS industry
        FROM fund_stock_holdings WHERE fund_code = ? AND report_date = ? ORDER BY weight DESC, stock_code`)
    const resultReports = reports.map((report) => ({
        reportDate: String(report.reportDate), full: Boolean(report.full),
        stocks: holdings.all(fundCode, String(report.reportDate)).map((stock) => ({
            code: String(stock.code), name: String(stock.name), weight: Number(stock.weight),
            industry: stock.industry == null ? null : String(stock.industry),
            market: String(stock.market) as 'CN' | 'unknown',
        })),
    }))
    return { allocations, reports: resultReports }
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
        WHERE fund_code = ? AND report_date = ? AND market = 'CN' GROUP BY industry_name ORDER BY SUM(weight) DESC
    `).all(fundCode, date)
    const industries = rows.map((row) => ({
        name: String(row.name), weight: Number(row.weight), stocks: JSON.parse(String(row.stocks)) as string[]
    }))
    return { fundCode, reportDate: date, industries }
}
