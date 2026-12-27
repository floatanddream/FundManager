import type { AlertCondition, AlertFrequency } from './alerts.js'

export interface AlertNotification {
    id: string;    //消息编号(必填)

    ruleId: string;    //触发时的规则编号，规则可能已删除(必填)

    fundCode: string;    //基金代码(必填)

    fundName: string;    //触发时基金名称(必填)

    condition: AlertCondition;    //预警条件(必填)

    frequency: AlertFrequency;    //提醒频率(必填)

    threshold: number;    //用户设定的正数阈值(必填)

    actualValue: number;    //净值或带方向的百分数(必填)

    baselineValue: number | null;    //涨跌基准净值或持仓成本(必填，可为空)

    source: 'estimate' | 'confirmed';    //行情来源(必填)

    marketTime: string;    //估值 UTC 时间或确认净值日期(必填)

    triggeredAt: string;    //生成消息的 UTC 时间(必填)

    readAt: string | null;    //首次已读 UTC 时间(必填，可为空)

    snapshot: {
        nav: number;    //触发净值(必填)

        baselineAt: string | null;    //上一净值日或锁定报价 UTC 时间(必填，可为空)

        shares: number | null;    //净值日持有份额(必填，可为空)

        cost: number | null;    //净值日持仓成本(必填，可为空)

        value: number | null;    //净值日持仓市值(必填，可为空)
    };    //触发依据(必填)
}

export interface AlertHistoryQuery {
    fundCode?: string;    //六位基金代码(非必填)

    unreadOnly?: boolean;    //只看未读(非必填)

    page?: number;    //从 1 开始(非必填)

    pageSize?: number;    //默认 20 条(非必填)
}

export interface AlertHistoryResponse {
    items: AlertNotification[];    //按触发时间倒序排列的消息(必填)

    total: number;    //符合筛选的总数(必填)

    page: number;    //当前页(必填)

    pageSize: number;    //每页数量(必填)
}

export interface AlertUnreadResponse {
    unreadCount: number;    //当前账本未读总数(必填)
}
