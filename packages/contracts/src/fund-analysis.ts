import type { FundPerformanceQuery } from './profit-trend.js'

export interface FundIndex {
    code: string    //公开指数代码(必填)

    name: string    //指数简称(必填)
}

export interface FundIndicesResponse {
    items: FundIndex[]    //可选参考指数(必填)
}

export interface FundComparisonQuery extends FundPerformanceQuery {
    indexCode: string    //参考指数代码(必填)
}

interface AnalysisResult {
    fundCode: string    //六位基金代码(必填)

    status: 'ready' | 'stale' | 'unsupported' | 'empty' | 'unavailable' | 'incomplete'    //数据状态(必填)
}

export interface ComparisonPoint {
    date: string    //共同交易日(必填)

    fundReturn: number    //自共同起点的基金收益率，百分数(必填)

    indexReturn: number    //自共同起点的参考指数收益率，百分数(必填)

    excess: number    //基金减指数，百分点(必填)
}

export interface FundComparisonResponse extends AnalysisResult {
    indexCode: string    //所选参考指数(必填)

    points: ComparisonPoint[]    //含起始零点，末点为区间结果(必填)
}

export interface DrawdownPoint {
    date: string    //净值日(必填)

    drawdown: number    //较区间内此前最高累计收益指数的回撤，百分数(必填)
}

export interface DrawdownSummary {
    maximum: number    //最大回撤，非正百分数(必填)

    current: number    //截至区间末的回撤，非正百分数(必填)

    peakDate: string | null    //最大回撤前的高点，无回撤为空(必填)

    troughDate: string | null    //最大回撤低点，无回撤为空(必填)

    recoveryDate: string | null    //首次修复日，未修复或无回撤为空(必填)

    declineDays: number | null    //高点至低点自然日数，无回撤为空(必填)

    recoveryDays: number | null    //低点至修复日自然日数，未修复或无回撤为空(必填)
}

export interface FundDrawdownResponse extends AnalysisResult {
    summary: DrawdownSummary | null    //无完整日收益时为空(必填)

    points: DrawdownPoint[]    //按日计算，再按周期取点(必填)
}
