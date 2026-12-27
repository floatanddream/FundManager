import type { LedgerCredential } from '@/stores/session'
import type { TradeMarkersResponse } from '@fundmanager/contracts'
import { requestJson } from '@/api/client'

/** 查询当前账本指定基金已确认的申购和赎回，并转换为图表展示字段。 */
export async function getFundTradeMarkers(credential: LedgerCredential, fundCode: string, signal?: AbortSignal) {
    return requestJson<TradeMarkersResponse>(
        '/api/funds/' + encodeURIComponent(fundCode) + '/trade-markers', credential, { signal }
    ).then((response) => response.items)
}
