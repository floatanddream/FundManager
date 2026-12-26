import type { DatabaseSync } from 'node:sqlite'
import type { Allocation, Portfolio } from '../funds/portfolio.js'
import type { OverlapView } from '@fundmanager/contracts'
import type { OverlapReport } from './store.js'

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

/**
 * 批量读取重叠分析需要的原始持仓，保留缺少行业分类的证券。
 *
 * @param db 已完成迁移的本地数据库
 * @param fundCodes 当前持有的基金代码
 * @param view 完整报告或最新披露范围
 * @returns 每只基金的目录、所选报告和最近资产配置
 */
export function readOverlapReports(db: DatabaseSync, fundCodes: string[], view: OverlapView): Map<string, OverlapReport> {
    const result = new Map<string, OverlapReport>()
    if (!fundCodes.length) return result

    const rows = db.prepare(`
        SELECT requested.value AS fundCode, f.fund_name AS fundName, f.fund_type AS fundType,
            a.report_date AS allocationDate, a.stock AS allocationStock, a.depositary_receipts AS depositaryReceipts,
            h.report_date AS reportDate, h.full_report AS fullReport, h.stock_code AS code,
            h.stock_name AS name, h.weight, h.market, i.industry_name AS industry
        FROM json_each(?) AS requested
        LEFT JOIN funds f ON f.fund_code = requested.value
        LEFT JOIN fund_asset_allocations a ON a.fund_code = requested.value AND a.report_date = (
            SELECT MAX(report_date) FROM fund_asset_allocations WHERE fund_code = requested.value
        )
        LEFT JOIN fund_stock_holdings h ON h.fund_code = requested.value AND h.report_date = (
            SELECT MAX(report_date) FROM fund_stock_holdings
            WHERE fund_code = requested.value AND (? = 0 OR full_report = 1)
        )
        LEFT JOIN stock_industries i ON i.stock_code = h.stock_code AND i.report_date = h.report_date AND h.market = 'CN'
        ORDER BY requested.value, h.weight DESC, h.stock_code
    `).all(JSON.stringify([...new Set(fundCodes)]), Number(view === 'full'))

    for (const row of rows) {
        const fundCode = String(row.fundCode)
        let fund = result.get(fundCode)
        if (!fund) {
            fund = {
                fundName: row.fundName == null ? null : String(row.fundName),
                fundType: row.fundType == null ? null : String(row.fundType),
                allocation: row.allocationDate == null ? null : {
                    reportDate: String(row.allocationDate),
                    stock: row.allocationStock == null ? null : Number(row.allocationStock),
                    depositaryReceipts: row.depositaryReceipts == null ? null : Number(row.depositaryReceipts)
                },
                report: row.reportDate == null ? null : {
                    reportDate: String(row.reportDate), full: Boolean(row.fullReport), stocks: []
                }
            }
            result.set(fundCode, fund)
        }
        if (fund.report && row.code != null) {
            fund.report.stocks.push({
                code: String(row.code),
                name: String(row.name),
                weight: Number(row.weight),
                market: String(row.market) as 'CN' | 'unknown',
                industry: row.industry == null ? null : String(row.industry)
            })
        }
    }
    return result
}
