import type { LedgerCredential } from '@/stores/session'
import type {
    AlertFundSummary, AlertRefreshResponse, AlertRuleResponse, CreateAlertRuleRequest, DeleteAlertRuleResponse, UpdateAlertRuleRequest,
} from '@fundmanager/contracts'
import { requestJson } from '@/api/client'

const rules = '/api/alerts/rules'
const funds = '/api/alerts/funds/'

/** 读取当前账本的全部规则，供已设预警列表按基金分组。 */
export function getAlertRules(credential: LedgerCredential, signal: AbortSignal) {
    return requestJson<AlertRuleResponse[]>(rules, credential, { signal })
}

/** 仅查询已保存行情，未持有基金也可以访问。 */
export function getAlertFund(credential: LedgerCredential, code: string, signal: AbortSignal) {
    return requestJson<AlertFundSummary>(funds + encodeURIComponent(code), credential, { signal })
}

/** 请求采集最新估值，后端返回本次刷新状态和按当前账本计算的摘要。 */
export function refreshAlertFund(credential: LedgerCredential, code: string) {
    return requestJson<AlertRefreshResponse>(funds + encodeURIComponent(code) + '/refresh', credential, { method: 'POST' }, false)
}

/** 新建独立档位，关闭自动重试以免网络异常时重复创建。 */
export function createAlertRule(credential: LedgerCredential, input: CreateAlertRuleRequest) {
    return requestJson<AlertRuleResponse>(rules, credential, { method: 'POST', body: JSON.stringify(input) }, false)
}

/** 仅提交变化字段，重设基准由服务端读取报价。 */
export function updateAlertRule(credential: LedgerCredential, id: string, patch: UpdateAlertRuleRequest) {
    const path = rules + '/' + encodeURIComponent(id)
    return requestJson<AlertRuleResponse>(path, credential, { method: 'PATCH', body: JSON.stringify(patch) }, false)
}

/** 按规则编号移除单个档位，保留同一基金的其他预警。 */
export function deleteAlertRule(credential: LedgerCredential, id: string) {
    return requestJson<DeleteAlertRuleResponse>(rules + '/' + encodeURIComponent(id), credential, { method: 'DELETE' }, false)
}
