export function success<T>(data: T, msg = '成功') {
    return { code: '0', data, msg }
}

export function failure(code: string, msg: string) {
    return { code, data: null, msg }
}

export function responseSchema(data: object) {
    return {
        type: 'object',
        required: ['code', 'data', 'msg'],
        properties: { code: { type: 'string' }, data, msg: { type: 'string' } }
    } as const
}
