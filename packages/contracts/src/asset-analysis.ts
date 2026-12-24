export type AssetAnalysisPeriod = '1m' | '3m' | '1y'

export interface AssetAnalysisQuery {
    period?: AssetAnalysisPeriod;    //从共同确认净值日向前计算的区间，默认近一个月(非必填)
}

export interface AssetAnalysisIssue {
    reason: 'delayed_nav' | 'no_common_date' | 'missing_baseline' | 'missing_nav'
        | 'calendar_unavailable' | 'insufficient_history';    //仅净值延迟允许回退后继续展示指标(必填)

    fundCode: string | null;    //受影响的六位基金代码，账本整体问题为 null(必填)

    date: string | null;    //该原因首次影响的北京日期 YYYY-MM-DD，无法定位时为 null(必填)
}

interface AssetAnalysisBase {
    period: AssetAnalysisPeriod;    //实际采用的查询区间(必填)

    fundCount: number;    //当前持有基金总数，含净值缺失的基金(必填)

    issues: AssetAnalysisIssue[];    //每只基金每种原因只列一次，无异常时为空数组(必填)
}

/** 仅使用确认净值。披露覆盖率由独立的行业接口提供。 */
export type AssetAnalysisResponse = AssetAnalysisBase & ({
    status: 'ready';    //已取得完整区间，可伴随净值延迟提示(必填)

    baselineDate: string;    //实际期初基准日，北京日期 YYYY-MM-DD(必填)

    endDate: string;    //共同确认净值截止日，北京日期 YYYY-MM-DD(必填)

    returnPercent: number;    //按日复合的时间加权收益率，2.56 表示 2.56%(必填)

    maxDrawdown: number;    //同一收益曲线的区间最大回撤，百分数，非正值(必填)
} | {
    status: 'empty' | 'incomplete';    //无当前持仓或计算依据不足(必填)

    baselineDate: string | null;    //实际基准日，无法确定时为 null(必填)

    endDate: string | null;    //共同截止日，无法确定时为 null(必填)

    returnPercent: null;    //缺少计算依据时不以零代替收益率(必填)

    maxDrawdown: null;    //缺少计算依据时不以零代替回撤(必填)
})
