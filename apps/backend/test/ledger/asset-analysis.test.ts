import { expect, test } from 'vitest'
import { calculateAssetAnalysis } from '../../src/ledger/asset-analysis.js'
import type { Quote, Trade } from '../../src/ledger/types.js'

// 构造确认交易和净值样本。
function buy(date: string, shares = 1000, nav = 1, fundCode = '000001', fee = 0): Trade {
    return {
        id: date + fundCode, userId: 'test', createdAt: date, fundCode, fundName: fundCode,
        date, type: 'buy', shares, nav, fee
    }
}

function quotes(entries: [string, number][]): Quote[] {
    return entries.map(([navDate, nav]) => ({ navDate, nav, source: 'confirmed' }))
}

test('申购按日末现金流计入，复合收益和回撤按期初市值计算', () => {
    const trades = [buy('2026-12-07'), buy('2026-12-08', 818.181818, 1.1)]
    const history = new Map([['000001', quotes([['2026-12-07', 1], ['2026-12-08', 1.1], ['2026-12-09', 1.045]])]])
    const result = calculateAssetAnalysis(trades, history, '1m', '2026-12-09', '', () => true)
    expect(result).toMatchObject({ status: 'ready', baselineDate: '2026-12-07', returnPercent: 4.5, maxDrawdown: -5 })
})

test('按期初市值与区间现金流核对两只基金的盈亏贡献', () => {
    const first = buy('2026-11-09')
    const second = buy(first.date, 500, 1, '000002')
    const { userId, fundCode, fundName } = first
    const trades: Trade[] = [
        first, second, buy('2026-11-10', 200),
        { id: 'sell', userId, fundCode, fundName, createdAt: '2026-11-11', date: '2026-11-11', type: 'sell', shares: 300, nav: 1, fee: 0 },
        { id: 'cash', userId, fundCode, fundName, createdAt: '2026-12-09', date: '2026-12-09', type: 'cash_dividend', dividendAmount: 10 }
    ]
    const history = new Map([
        ['000001', quotes([[first.date, 1], ['2026-11-10', 1], ['2026-11-11', 1], ['2026-12-09', 1.055556]])],
        ['000002', quotes([[first.date, 1], ['2026-12-09', 0.96]])]
    ])
    const result = calculateAssetAnalysis(trades, history, '1m', '2026-12-09', '', () => false)
    expect(result).toMatchObject({
        totalProfit: 40, cashFlow: { openingValue: 1500, closingValue: 1430, buyAmount: 200, sellAmount: 300, cashDividend: 10 },
        contributions: [
            { fundCode: '000001', openingValue: 1000, closingValue: 950, profit: 60, returnPercent: 6.67 },
            { fundCode: '000002', profit: -20, returnPercent: -4 }
        ]
    })
})

test('区间内建仓按实付计入首笔手续费，只有建仓日的基金不显示收益率', () => {
    const first = buy('2026-12-07')
    const second = buy('2026-12-08', 100, 1, '000002', 0.15)
    const history = new Map([
        [first.fundCode, quotes([[first.date, 1], [second.date, 1]])],
        [second.fundCode, quotes([[second.date, 1]])]
    ])
    expect(calculateAssetAnalysis([first, second], history, '1m', second.date, '', () => true)).toMatchObject({
        totalProfit: -0.15, cashFlow: { openingValue: 0, buyAmount: 1100.15 },
        contributions: [{ profit: 0, returnPercent: 0 }, { profit: -0.15, returnPercent: null }]
    })
})

test('共同日期回退保留延迟基金提示', () => {
    const trades = [buy('2026-12-07'), buy('2026-12-07', 1000, 1, '000002')]
    const history = new Map([
        ['000001', quotes([['2026-12-07', 1], ['2026-12-08', 1.1], ['2026-12-09', 1.2]])],
        ['000002', quotes([['2026-12-07', 1], ['2026-12-08', 0.9]])]
    ])
    expect(calculateAssetAnalysis(trades, history, '1m', '2026-12-09', '', () => true)).toMatchObject({
        status: 'ready', endDate: '2026-12-08', returnPercent: 0, maxDrawdown: 0,
        issues: [{ reason: 'delayed_nav', fundCode: '000002', date: '2026-12-09' }]
    })
})

test('持仓期间缺失净值或未知日历时阻止计算', () => {
    const history = new Map([['000001', quotes([['2026-12-07', 1], ['2026-12-09', 1.1]])]])
    const trades = [buy('2026-12-07')]
    for (const [day, reason] of [[true, 'missing_nav'], [null, 'calendar_unavailable']] as const) {
        expect(calculateAssetAnalysis(trades, history, '1m', '2026-12-09', '', () => day)).toMatchObject({
            status: 'incomplete', returnPercent: null, issues: [{ reason, fundCode: '000001', date: '2026-12-08' }]
        })
    }
})

test('连续延迟跨过周末时只提示首个应公布的交易日', () => {
    const history = new Map([['000001', quotes([['2026-12-17', 1], ['2026-12-18', 1.05]])]])
    const result = calculateAssetAnalysis([buy('2026-12-17')], history, '1m', '2026-12-22', '2026-12-22',
        (date) => date !== '2026-12-19' && date !== '2026-12-20')
    expect(result).toMatchObject({
        status: 'ready', endDate: '2026-12-18', returnPercent: 5,
        issues: [{ reason: 'delayed_nav', fundCode: '000001', date: '2026-12-21' }]
    })
})

test('清仓后重买期间不要求净值并保留此前收益', () => {
    const sell: Trade = {
        id: 'sell', userId: 'test', createdAt: '2026-12-08', fundCode: '000001', fundName: '000001',
        date: '2026-12-08', type: 'sell', shares: 1000, nav: 1.1, fee: 0
    }
    const trades = [buy('2026-12-07'), sell, buy('2026-12-10', 1000, 1.1)]
    const history = new Map([['000001', quotes([
        ['2026-12-07', 1], ['2026-12-08', 1.1], ['2026-12-10', 1.1], ['2026-12-11', 1.21]
    ])]])
    expect(calculateAssetAnalysis(trades, history, '1m', '2026-12-11', '', () => true)).toMatchObject({
        status: 'ready', returnPercent: 21, maxDrawdown: 0
    })
})

test('无持仓和仅有建仓基准分别返回空仓和历史不足', () => {
    expect(calculateAssetAnalysis([], new Map(), '1m', '2026-12-07', '', () => null).status).toBe('empty')
    const history = new Map([['000001', quotes([['2026-12-07', 1]])]])
    expect(calculateAssetAnalysis([buy('2026-12-07')], history, '1m', '2026-12-07', '', () => null))
        .toMatchObject({ status: 'incomplete', issues: [{ reason: 'insufficient_history' }] })
})

test('无费部分赎回和除息后的两种分红方式均不产生虚假回撤', () => {
    const first = buy('2026-12-07')
    const common = {
        id: 'second', fundCode: first.fundCode, fundName: first.fundName, date: '2026-12-08', userId: 'test', createdAt: '2026-12-08'
    }
    const samples: Trade[] = [
        { ...common, type: 'sell', nav: 1, fee: 0, shares: 400 },
        { ...common, type: 'cash_dividend', dividendAmount: 10 },
        { ...common, type: 'dividend_reinvestment', shares: 10.10101, dividendAmount: 10 }
    ]
    for (const trade of samples) {
        const nav = trade.type === 'sell' ? 1 : 0.99
        const history = new Map([[first.fundCode, quotes([[first.date, 1], [trade.date, nav]])]])
        expect(calculateAssetAnalysis([first, trade], history, '1m', trade.date, '', () => true))
            .toMatchObject({
                status: 'ready', returnPercent: 0, maxDrawdown: 0, totalProfit: 0,
                cashFlow: { buyAmount: 1000, cashDividend: trade.type === 'cash_dividend' ? 10 : 0 }
            })
    }
})

test('期初已空仓的基金在区间重买时不带入上次清仓的收益', () => {
    const first = buy('2026-09-01')
    const sell: Trade = {
        id: 'sell', userId: 'test', createdAt: '2026-09-02', fundCode: first.fundCode, fundName: first.fundName,
        date: '2026-09-02', type: 'sell', shares: 1000, nav: 1.5, fee: 0
    }
    const trades = [first, sell, buy('2026-11-09', 1000, 1, '000002'), buy('2026-12-08')]
    const history = new Map([
        ['000001', quotes([['2026-12-08', 1], ['2026-12-09', 1]])],
        ['000002', quotes([['2026-11-09', 1], ['2026-12-08', 1], ['2026-12-09', 1]])]
    ])
    const result = calculateAssetAnalysis(trades, history, '1m', '2026-12-09', '', (date) => history.get('000002')!
        .some((quote) => quote.navDate === date))
    expect(result).toMatchObject({ status: 'ready', baselineDate: '2026-11-09', returnPercent: 0, maxDrawdown: 0 })
})
