import type { AlertPauseReason } from '@fundmanager/contracts'
import type { IntradayEstimate, Position, Quote } from '../ledger/types.js'

/** 估值按报价时刻识别，确认净值按净值日识别。 */
export type MarketEvent = {
    source: 'estimate';    //盘中行情(必填)

    estimate: IntradayEstimate;    //当前报价(必填)

    previousNav: Quote | null;    //估值日前最近确认净值(必填，可为空)
} | {
    source: 'confirmed';    //收盘后确认净值(必填)

    quote: Quote;    //新净值(必填)
}

export interface Evaluation {
    position?: Pick<Position, 'shares' | 'cost' | 'value'>;    //仅持仓亏损保留净值日计算依据(非必填)

    status: 'matched' | 'unmatched' | 'skipped';    //条件判断结果(必填)

    actual: number | null;    //净值或带方向的百分数(必填，可为空)

    threshold: number;    //规则原始阈值(必填)

    baseline: number | null;    //比较基准(必填，可为空)

    marketTime: string;    //估值时间或净值日期(必填)

    reason: AlertPauseReason | null;    //跳过原因(必填，可为空)
}
