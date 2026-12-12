export type TrendPeriod = 'today' | '1w' | '1m' | '3m' | '1y' | 'all' | 'custom'

export type FundPeriod = Exclude<TrendPeriod, 'today'> | '6m' | '3y'

export type TrendInterval = 'day' | 'week' | 'month' | 'year'

interface DateRange {
    startDate?: string;    //自定义范围的起始日，含当天(非必填)

    endDate?: string;    //自定义范围的结束日，含当天(非必填)
}

export interface ProfitTrendQuery extends DateRange {
    period: TrendPeriod;    //按北京日期选择的查看范围(必填)

    interval: TrendInterval;    //历史曲线取点粒度，今日使用原始估值时间(必填)
}

export interface FundPerformanceQuery extends DateRange {
    period: FundPeriod;    //基金历史区间(必填)

    interval: TrendInterval;    //每个周期取最后一个净值点(必填)
}

export interface FundNavPoint {
    date: string;    //净值日期(必填)

    nav: number;    //确认单位净值(必填)

    cumulativeNav: number | null;    //累计净值，未披露时为空(必填)

    changePercent: number | null;    //平台日增长率，单位为百分数，缺失时为空(必填)
}

export interface FundPerformanceResponse {
    fundCode: string;    //基金代码(必填)

    source: 'collector' | 'local';    //采集器历史或本地已有净值(必填)

    changePercent: number | null;    //区间涨跌幅，单位为百分数，缺少依据时为空(必填)

    points: FundNavPoint[];    //按净值日期升序排列(必填)
}

export interface IntradayHistoryPoint {
    estimatedAt: string;    //估值时间，UTC 格式(必填)

    nav: number;    //当时的预估单位净值(必填)

    changePercent: number;    //当时的预估涨跌幅，单位为百分数(必填)

    dailyProfit: number | null;    //按当日持仓计算的预估日收益，无持仓或缺少基准时为空(必填)
}

export interface IntradayHistoryResponse {
    fundCode: string;    //基金代码(必填)

    date: string;    //实际查看的北京日期(必填)

    previousDate: string | null;    //上一个可切换日期，无数据时为空(必填)

    nextDate: string | null;    //下一个可切换日期，无数据时为空(必填)

    isTradingDay: boolean | null;    //该日是否交易，未知时为空(必填)

    confirmedNav: number | null;    //同日确认单位净值，尚未取得时为空(必填)

    points: IntradayHistoryPoint[];    //按估值时间升序排列的已保存记录(必填)
}

export interface ProfitTrendPoint {
    date: string;    //净值日或盘中估值日期(必填)

    estimatedAt?: string;    //仅盘中估值提供 UTC 时间(非必填)

    nav: number;    //单位净值或预估净值(必填)

    shares: number;    //持有份额(必填)

    value: number;    //参考市值(必填)

    totalProfit: number;    //截至该时点的累计盈亏(必填)

    dailyProfit: number | null;    //该日收益或盘中预估日收益，基准缺失时为空(必填)
}

export interface ProfitTrendResponse extends ProfitTrendQuery {
    fundCode: string;    //账本内的基金代码(必填)

    source: 'confirmed' | 'estimated' | 'unavailable';    //曲线数据来源或暂无数据(必填)

    totalProfit: number | null;    //最近确认净值日累计盈亏，无确认净值时为空(必填)

    periodProfit: number | null;    //所选区间收益，基准或区间数据缺失时为空(必填)

    points: ProfitTrendPoint[];    //按日期或估值时间升序排列的数据点(必填)

    status: 'ready' | 'pending';    //所需数据是否待补齐(必填)

    isTradingDay: boolean | null;    //今日是否交易，日历不可用或查询历史时为空(必填)
}
