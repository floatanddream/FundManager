import type { Dividend, FundDcaPoint, FundDcaRequest, FundDcaResponse, FundNavPoint, Split } from '@fundmanager/contracts'

/** 按历史净值、分红与折算模拟定投，不写入账本。 */
export function simulateFundDca(
    fundCode: string, request: FundDcaRequest, history: FundNavPoint[], dividends: Dividend[], splits: Split[]
): FundDcaResponse {
    const rows = history.filter((point) => point.date >= request.startDate && point.date <= request.endDate)
    if (!rows.length) return emptyResult(fundCode)
    const end = rows.at(-1)!.date
    const periods = request.frequency === 'day'
        ? rows.map((point) => point.date)
        : scheduleDates(request.startDate, request.endDate, request.frequency)
    const executions = new Set<string>()
    let navIndex = 0
    for (const period of periods) {
        while (navIndex < rows.length && rows[navIndex].date < period) navIndex++
        if (rows[navIndex]) executions.add(rows[navIndex].date)
    }
    const skippedPeriods = periods.length - executions.size
    const warnings: string[] = []
    if (skippedPeriods) warnings.push('区间内没有后续净值或多期顺延至同一天时，只在可执行日扣款一次。')
    if (request.startDate < history[0].date) warnings.push('起始日早于可用净值，首次投入从首个有效净值日开始。')
    if (Date.parse(request.endDate) - Date.parse(end) > 7 * 86_400_000) warnings.push('近期净值不足，市值只计算到最后可用净值日。')

    const events = dividends.filter((event) => event.recordDate >= request.startDate && event.exDate <= end)
    const registrations = [...events].sort((a, b) => a.recordDate.localeCompare(b.recordDate))
    const distributions = [...events].sort((a, b) => a.exDate.localeCompare(b.exDate))
    const conversions = splits.filter((event) => event.date >= request.startDate).sort((a, b) => a.date.localeCompare(b.date))
    const records = new Map<Dividend, number>()
    let registered = 0
    let distributed = 0
    let converted = 0
    let shares = 0
    let invested = 0
    let cashDividends = 0
    let receivable = 0
    const flows: { date: string; amount: number }[] = []
    const points: FundDcaPoint[] = []
    for (const point of rows) {
        // 当日申购不享受本次权益。按登记日的既有份额锁定分红，不把之后买入的份额计入。
        while (registered < registrations.length && registrations[registered].recordDate <= point.date) {
            records.set(registrations[registered++], shares)
        }
        while (converted < conversions.length && conversions[converted].date <= point.date) {
            shares *= Number(conversions[converted++].ratio.slice(2))
        }
        while (distributed < distributions.length && distributions[distributed].exDate <= point.date) {
            const event = distributions[distributed++]
            const cash = (records.get(event) ?? 0) * event.cashPerShare
            if (!cash) continue
            if (request.dividendMode === 'reinvest') {
                shares += cash / point.nav
                if (event.exDate !== point.date) warnings.push(`${event.exDate} 缺少除息日净值，按 ${point.date} 净值再投。`)
            } else if (event.paymentDate && event.paymentDate <= end) {
                cashDividends += cash
                flows.push({ date: event.paymentDate, amount: cash })
            } else {
                receivable += cash
            }
        }
        if (executions.has(point.date)) {
            shares += request.amount / (1 + request.feeRate) / point.nav
            invested += request.amount
            flows.push({ date: point.date, amount: -request.amount })
        }
        points.push({ date: point.date, invested, value: shares * point.nav })
    }
    const value = points.at(-1)!.value
    const profit = value + cashDividends + receivable - invested
    const xirrPercent = calculateXirr([...flows, { date: end, amount: value + receivable }])
    return {
        fundCode, status: warnings.length ? 'partial' : 'ready', invested, value, dividends: cashDividends, receivable, profit,
        returnPercent: profit / invested * 100, xirrPercent, actualContributions: executions.size, skippedPeriods, points, warnings,
    }
}

function scheduleDates(start: string, end: string, frequency: 'week' | 'month'): string[] {
    const cursor = new Date(start + 'T00:00:00Z')
    const last = new Date(end + 'T00:00:00Z')
    const dayOfMonth = cursor.getUTCDate()
    const dates: string[] = []
    while (cursor <= last) {
        dates.push(cursor.toISOString().slice(0, 10))
        if (frequency === 'week') cursor.setUTCDate(cursor.getUTCDate() + 7)
        else {
            cursor.setUTCDate(1)
            cursor.setUTCMonth(cursor.getUTCMonth() + 1)
            cursor.setUTCDate(Math.min(dayOfMonth, new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).getUTCDate()))
        }
    }
    return dates
}

function calculateXirr(flows: { date: string; amount: number }[]): number | null {
    if (!flows.some((flow) => flow.amount < 0) || !flows.some((flow) => flow.amount > 0)) return null
    if (new Set(flows.map((flow) => flow.date)).size < 2) return null
    const first = Date.parse(flows[0].date + 'T00:00:00Z')
    const dated = flows.map(({ date, amount }) => ({ years: (Date.parse(date) - first) / 31_536_000_000, amount }))
    const npv = (rate: number) => dated.reduce((sum, flow) => sum + flow.amount / (1 + rate) ** flow.years, 0)
    let low = -0.9999
    let high = 10
    while (npv(low) * npv(high) > 0 && high < 100000) high = high * 2 + 1
    if (npv(low) * npv(high) > 0) return null
    for (let index = 0; index < 100; index++) {
        const middle = (low + high) / 2
        if (npv(middle) > 0) low = middle
        else high = middle
    }
    return (low + high) / 2 * 100
}

function emptyResult(fundCode: string): FundDcaResponse {
    return {
        fundCode, status: 'unavailable', invested: 0, value: 0, dividends: 0, receivable: 0, profit: 0, returnPercent: 0,
        xirrPercent: null, actualContributions: 0, skippedPeriods: 0, points: [], warnings: ['所选区间没有可用净值。'],
    }
}
