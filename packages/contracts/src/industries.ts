export type IndustryView = 'official' | 'latest' | 'full'

interface IndustryWeight {
    stocks?: string[];    //按股票穿透时参与计算的股票名称和代码(非必填)

    name: string;    //披露行业名称(必填)

    weight: number;    //占基金净值的百分比，按百分点表示(必填)
}

/** 同一只基金同一报告期的行业配置，不含合计行。 */
export interface IndustryReport {
    fundCode: string;    //基金代码(必填)

    reportDate: string;    //报告截止日(必填)

    industries: IndustryWeight[];    //可识别的行业权重(必填)
}

export type FundIndustriesResponse = IndustryReport | null

interface IndustryFund {
    fundCode: string;    //基金代码(必填)

    fundName: string;    //基金显示名称(必填)

    reportDate: string | null;    //报告截止日，暂无披露时为 null(必填)
}

interface IndustryContribution extends IndustryFund {
    stocks?: string[];    //该基金归入此行业的股票名称和代码(非必填)

    reportDate: string;    //所用报告的截止日(必填)

    value: number;    //该基金在本行业的折算金额，单位元(必填)
}

interface AssetIndustry {
    name: string;    //行业名称(必填)

    value: number;    //合计折算金额，单位元(必填)

    weight: number;    //占组合总市值的百分比(必填)

    funds: IndustryContribution[];    //参与本行业汇总的持仓(必填)
}

/** 组合占比均为百分点，分母包含暂无行业披露的持仓。 */
export interface AssetIndustriesResponse {
    totalValue: number;    //当前持仓总市值，单位元(必填)

    coverage: number;    //已识别行业覆盖率(必填)

    unknownValue: number;    //未知及其他资产金额，单位元(必填)

    unknownWeight: number;    //未知及其他资产占比(必填)

    industries: AssetIndustry[];    //已识别行业，按金额降序(必填)

    funds: IndustryFund[];    //全部持有基金及采用的报告期(必填)
}

/** 股票、债券和现金均为占基金净值的百分点，其他净额可为负。 */
export interface AllocationResponse {
    totalValue: number;    //组合市值(必填)

    funds: IndustryFund[];    //各持仓采用的报告截止日期(必填)

    items: {
        name: string;    //资产类别(必填)

        value: number;    //折算金额(必填)

        weight: number;    //占组合市值百分比(必填)
    }[];    //含其他资产与负债净额及未披露部分(必填)
}
