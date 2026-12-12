import type { ApiErrorResponse, ApiSuccess } from '@fundmanager/contracts'
import type { FastifyReply } from 'fastify'

/**
 * 保留接口数据的类型，并由调用方说明此次请求的具体结果。
 *
 * @param data 要返回给调用方的业务数据
 * @param msg 描述操作和结果的提示
 * @param statusCode 默认 200，创建记录时传入路由实际返回的 201
 */
export function success<T>(data: T, msg: string, statusCode = 200): ApiSuccess<T> {
    return { code: statusCode, errorCode: null, data, msg }
}

/** 用同一个状态码设置 HTTP 响应及 JSON 的 code，具体错误类型由 errorCode 区分。 */
export function sendFailure(reply: FastifyReply, statusCode: number, errorCode: string, msg: string) {
    const body: ApiErrorResponse = { code: statusCode, errorCode, data: null, msg }
    return reply.code(statusCode).send(body)
}

/** 以同一响应外层结构序列化接口声明的业务字段。 */
export function responseSchema(data: object) {
    return {
        type: 'object',
        required: ['code', 'errorCode', 'data', 'msg'],
        properties: {
            code: { type: 'integer' },
            errorCode: { type: ['string', 'null'] },
            data,
            msg: { type: 'string' }
        }
    } as const
}
