import type { FundPeriod, ReturnPeriod } from '@fundmanager/contracts'

export const returnPeriods: readonly ReturnPeriod[] = ['1w', '1m', '3m', '6m', '1y', '3y', 'all']

export const fundPeriods: readonly FundPeriod[] = [...returnPeriods, 'custom']

export const periodLabels = {
    today: '今日', '1w': '近1周', '1m': '近1月', '3m': '近3月', '6m': '近6月', '1y': '近1年', '3y': '近3年',
    all: '成立以来', custom: '自定义',
}
