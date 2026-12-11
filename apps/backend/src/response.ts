import type { ApiErrorResponse, ApiSuccess } from '@fundmanager/contracts'

/**
 * 保留接口数据的类型，并由调用方说明此次请求的具体结果。
 *
 * @param data 要返回给调用方的业务数据
 * @param msg 描述操作和结果的提示
 */
export function success<T>(data: T, msg: string): ApiSuccess<T> {
    return { code: '0', data, msg }
}

/** HTTP 状态由路由设置，错误响应统一返回空业务数据。 */
export function failure(code: string, msg: string): ApiErrorResponse {
    return { code, data: null, msg }
}

/** 以同一响应外层结构序列化接口声明的业务字段。 */
export function responseSchema(data: object) {
    return {
        type: 'object',
        required: ['code', 'data', 'msg'],
        properties: { code: { type: 'string' }, data, msg: { type: 'string' } }
    } as const
}
