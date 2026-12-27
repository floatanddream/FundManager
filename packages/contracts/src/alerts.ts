/** 净值阈值以元计，其他条件用正百分数表示幅度，3 表示 3%。 */
export type AlertCondition = 'navBelow' | 'navAbove' | 'dailyDrop' | 'dailyRise' | 'relativeDrop' | 'relativeRise' | 'holdingLoss'

export type AlertFrequency = 'once' | 'daily' | 'eachCrossing'

export type AlertPauseReason = 'marketClosed' | 'calendarUnavailable' | 'missingEstimate' | 'staleEstimate' | 'missingPreviousNav'
    | 'missingConfirmedNav' | 'noPosition' | 'missingCost'

export interface AlertBaseline {
    nav: number;    //锁定的估算单位净值(必填)

    estimatedAt: string;    //来源报价的 UTC 时间(必填)
}

export interface CreateAlertRuleRequest {
    fundCode: string;    //基金代码(必填)

    condition: AlertCondition;    //方向及阈值单位(必填)

    threshold: number;    //正数阈值(必填)

    frequency?: AlertFrequency;    //提醒频率，默认一次(非必填)

    enabled?: boolean;    //用户开关，默认开启(非必填)
}

/** 基金和条件固定，避免修改时将净值阈值误作百分比。 */
export interface UpdateAlertRuleRequest {
    threshold?: number;    //新阈值(非必填)

    frequency?: AlertFrequency;    //提醒频率(非必填)

    enabled?: boolean;    //用户开关(非必填)

    resetBaseline?: boolean;    //仅相对涨跌幅允许主动重设基准(非必填)
}

export interface AlertRule extends Required<CreateAlertRuleRequest> {
    id: string;    //独立规则编号(必填)

    baseline: AlertBaseline | null;    //相对涨跌幅基准，其他条件为空(必填，可为空)

    effectiveAfter: string;    //仅处理晚于该 UTC 时间的新数据(必填)

    createdAt: string;    //创建时间(必填)

    updatedAt: string;    //最近修改时间(必填)
}

export interface AlertRuleResponse extends AlertRule {
    fundName: string;    //列表中的基金名称(必填)

    pauseReason: AlertPauseReason | null;    //数据不可用原因，独立于用户开关(必填，可为空)
}

export interface AlertFundSummary {
    fundCode: string;    //基金代码(必填)

    fundName: string;    //基金名称(必填)

    intradaySupported: boolean;    //基金类型是否允许设置盘中规则(必填)

    previousNav: { nav: number; navDate: string } | null;    //估值日之前的日涨跌基准(必填，可为空)

    estimateStatus: 'available' | 'marketClosed' | 'calendarUnavailable' | 'missingEstimate' | 'staleEstimate';    //盘中报价状态(必填)

    estimate: AlertBaseline | null;    //最近估值，状态不可用时仅供回看(必填，可为空)

    dailyChangePercent: number | null;    //缺少有效估值或上一确认净值时为空(必填，可为空)

    confirmedNav: { nav: number; navDate: string } | null;    //最新确认净值和日期(必填，可为空)

    position: AlertPositionSummary | null;    //当前持仓，未持有时为空(必填，可为空)

    rules: AlertRuleResponse[];    //当前账本该基金的规则(必填)
}

export interface AlertRefreshResponse {
    status: 'updated' | 'unchanged' | 'missing' | 'stale' | 'cached' | 'closed';    //本次采集结果(必填)

    summary: AlertFundSummary;    //按当前账本实时读取的摘要(必填)
}

export interface DeleteAlertRuleResponse {
    id: string;    //已删除的规则编号(必填)
}

export interface AlertPositionSummary {
    shares: number;    //持有份额(必填)

    value: number | null;    //按确认净值计算的市值(必填，可为空)

    cost: number;    //剩余成本(必填)

    returnPercent: number | null;    //持有收益率百分数(必填，可为空)
}
