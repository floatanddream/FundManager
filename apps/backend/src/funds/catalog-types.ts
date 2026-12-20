import type { FundFiltersResponse, FundListQuery, FundListResponse } from '@fundmanager/contracts'

/** 市场目录与用户账本分开存储，代码保留前导零。 */
export interface CatalogFund {
    fundCode: string    //六位基金代码(必填)

    fundName: string    //基金简称(必填)

    fundType: string | null    //来源类型(必填，可为空)

    pinyin: string | null    //拼音全称(必填，可为空)

    pinyinAbbr: string | null    //拼音缩写(必填，可为空)
}

/** 批量行情仅用于市场查询，不写入个人收益使用的历史净值。 */
export interface MarketQuote {
    fundCode: string    //基金代码(必填)

    navDate: string    //实际净值日期(必填)

    nav: number    //单位净值(必填)

    cumulativeNav: number | null    //累计净值(必填，可为空)

    dailyChangePercent: number | null    //同日涨跌幅，单位为百分点(必填，可为空)

    source: 'open' | 'exchange' | 'ranking'    //行情来源(必填)
}

/** 搜索标签与持仓报告中的行业分类独立。 */
export interface FundTag {
    tagCode: string    //上游板块代码(必填)

    tagName: string    //板块名称(必填)

    category: 'industry' | 'concept'    //板块分类(必填)
}

/** 一个来源或一个标签独立记录进度，时间统一保存为 UTC ISO 字符串。 */
export interface SyncState {
    taskKey: string    //任务标识(必填)

    lastSuccessAt: string | null    //上一次成功时间(必填，可为空)

    lastAttemptAt: string    //最近一次尝试时间(必填)

    retryCount: number    //连续重试次数(必填)

    nextRetryAt: string | null    //下次重试时间(必填，可为空)

    lastError: string | null    //最近失败原因(必填，可为空)
}

export interface EtfListing {
    fundCode: string    //交易所公布的六位代码(必填)

    market: 'SH' | 'SZ'    //上市市场(必填)
}

/** 批量更新返回实际变更行数，长批次可在事务之间取消。 */
export interface CatalogStore {
    replaceEtfs(items: EtfListing[]): number

    getEtfMarket(code: string): EtfListing['market'] | null

    getFund(fundCode: string): CatalogFund | undefined

    search(query: FundListQuery, held: ReadonlySet<string>): FundListResponse

    filters(): FundFiltersResponse

    upsertFunds(items: CatalogFund[], signal?: AbortSignal): Promise<number>

    upsertQuotes(items: MarketQuote[], signal?: AbortSignal): Promise<number>

    upsertTags(items: FundTag[]): number

    replaceTagFunds(tagCode: string, fundCodes: string[]): number

    listTags(): FundTag[]

    listFundTags(fundCode: string): FundTag[]

    getNames(): ReadonlyMap<string, string>

    getQuote(fundCode: string): MarketQuote | undefined

    listTagFunds(tagCode: string): string[]

    getState(taskKey: string): SyncState | undefined

    saveState(state: SyncState): void
}
