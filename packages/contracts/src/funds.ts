export interface FundNameResponse {
    fundName: string;    //从基金目录或账本交易匹配的名称(必填)
}

/** 多选项使用重复的同名查询参数，同组取并集、不同组取交集。 */
export interface FundListQuery {
    keyword?: string;    //基金代码、简称、全拼或首字母(非必填)

    types?: string[];    //基金类型，缺失类型写作未分类(非必填)

    industries?: string[];    //行业代码(非必填)

    concepts?: string[];    //概念代码(非必填)

    heldOnly?: boolean;    //仅当前账本仍持有的基金(非必填)

    sortBy?: 'fundCode' | 'nav' | 'dailyChangePercent';    //默认按基金代码排序(非必填)

    order?: 'asc' | 'desc';    //默认升序(非必填)

    page?: number;    //从 1 开始(非必填)

    pageSize?: 20 | 50 | 100;    //默认 20 条(非必填)
}

export interface FundListItem {
    fundCode: string;    //六位基金代码(必填)

    fundName: string;    //基金简称(必填)

    fundType: string;    //缺失时为未分类(必填)

    nav: number | null;    //单位净值(必填，可为空)

    navDate: string | null;    //实际净值日期(必填，可为空)

    dailyChangePercent: number | null;    //日涨跌幅，单位为百分点(必填，可为空)

    isHeld: boolean;    //当前账本是否持有(必填)
}

export interface FundListResponse {
    items: FundListItem[];    //当前页基金(必填)

    total: number;    //筛选后的总记录数(必填)

    page: number;    //当前页码(必填)

    pageSize: number;    //每页条数(必填)
}

export interface FundFilterTag {
    tagCode: string;    //主题代码(必填)

    tagName: string;    //主题名称(必填)
}

export interface FundFiltersResponse {
    types: string[];    //基金类型(必填)

    industries: FundFilterTag[];    //可选行业(必填)

    concepts: FundFilterTag[];    //可选概念(必填)
}
