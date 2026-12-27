import type {
    AlertFundSummary, AlertRefreshResponse, AlertRuleResponse, CreateAlertRuleRequest, DeleteAlertRuleResponse, UpdateAlertRuleRequest,
} from '@fundmanager/contracts'
import { requestJson } from '@/api/client'

const rules = '/api/alerts/rules'
const funds = '/api/alerts/funds/'

/** 读取当前账本的全部规则，供已设预警列表按基金分组。 */
export function getAlertRules(token: string, signal: AbortSignal) {
    return requestJson<AlertRuleResponse[]>(rules, token, { signal })
}

/** 仅查询已保存行情，未持有基金也可以访问。 */
export function getAlertFund(token: string, code: string, signal: AbortSignal) {
    return requestJson<AlertFundSummary>(funds + encodeURIComponent(code), token, { signal })
}

/** 请求采集最新估值，后端返回本次刷新状态和按当前账本计算的摘要。 */
export function refreshAlertFund(token: string, code: string) {
    return requestJson<AlertRefreshResponse>(funds + encodeURIComponent(code) + '/refresh', token, { method: 'POST' }, false)
}

/** 新建独立档位，关闭自动重试以免网络异常时重复创建。 */
export function createAlertRule(token: string, input: CreateAlertRuleRequest) {
    return requestJson<AlertRuleResponse>(rules, token, { method: 'POST', body: JSON.stringify(input) }, false)
}

/** 仅提交变化字段，重设基准由服务端读取报价。 */
export function updateAlertRule(token: string, id: string, patch: UpdateAlertRuleRequest) {
    const path = rules + '/' + encodeURIComponent(id)
    return requestJson<AlertRuleResponse>(path, token, { method: 'PATCH', body: JSON.stringify(patch) }, false)
}

/** 按规则编号移除单个档位，保留同一基金的其他预警。 */
export function deleteAlertRule(token: string, id: string) {
    return requestJson<DeleteAlertRuleResponse>(rules + '/' + encodeURIComponent(id), token, { method: 'DELETE' }, false)
}
