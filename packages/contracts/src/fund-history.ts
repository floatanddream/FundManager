import type { FundNavPoint, FundPerformanceQuery, TrendInterval } from './profit-trend.js'

export type HistoryStatus = 'ready' | 'stale' | 'empty' | 'unsupported' | 'unavailable'

export type BarSource = 'eastmoney' | 'sina'

export type EtfMarket = 'SH' | 'SZ'

export type FundKlinesQuery = Partial<FundPerformanceQuery>

export interface FundNavHistoryQuery {
    startDate?: string    //起始日，含当天(非必填)

    endDate?: string    //截止日，含当天(非必填)

    page?: number    //页码，从 1 开始(非必填)

    pageSize?: 20 | 50 | 100    //每页记录数(非必填)
}

interface HistoryResult {
    fundCode: string    //基金代码(必填)

    status: HistoryStatus    //数据可用性(必填)
}

export interface FundNavHistoryResponse extends HistoryResult {
    items: FundNavPoint[]    //净值日期倒序(必填)

    total: number    //日期筛选后总条数(必填)

    page: number    //页码(必填)

    pageSize: number    //每页记录数(必填)

    source: 'collector' | 'local' | null    //净值来源(必填，可为空)
}

export interface Dividend {
    recordDate: string    //权益登记日(必填)

    exDate: string    //除息日(必填)

    paymentDate: string | null    //发放日(必填，可为空)

    cashPerShare: number    //每份现金分红，元(必填)
}

export interface Split {
    date: string    //折算日(必填)

    kind: string    //公告类型(必填)

    ratio: string    //原始折算比例(必填)
}

export interface PublicEvents {
    dividends: Dividend[]    //包含已公告的未来分红(必填)

    splits: Split[]    //份额折算记录(必填)
}

export interface DailyBar {
    date: string    //成交日期(必填)

    open: number    //开盘价(必填)

    high: number    //最高价(必填)

    low: number    //最低价(必填)

    close: number    //收盘价(必填)

    volumeLots: number | null    //成交量，手(必填，可为空)

    amount: number | null    //成交额，元(必填，可为空)
}

export interface FundEventsResponse extends HistoryResult {
    dividends: (Dividend & { status: 'upcoming' | 'exDividend' | 'paid' })[]    //按公告日期判断进度，不代表个人到账(必填)

    splits: Split[]    //按折算日期倒序(必填)

    updatedAt: string | null    //最近成功采集时间(必填，可为空)
}

export interface FundKlinesResponse extends HistoryResult {
    market: EtfMarket | null    //上市市场(必填，可为空)

    source: BarSource | null    //日线来源(必填，可为空)

    adjust: 'none'    //不复权(必填)

    interval: TrendInterval    //自然周期(必填)

    bars: DailyBar[]    //按周期末实际交易日升序(必填)
}
