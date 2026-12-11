export interface ApiResponse<T> {
    code: string;    //业务状态码(必填)

    data: T;    //接口返回的业务数据(必填)

    msg: string;    //具体操作结果或错误说明(必填)
}

export interface ApiSuccess<T> extends ApiResponse<T> {
    code: '0';    //成功业务状态码(必填)
}

export type ApiErrorResponse = ApiResponse<null>
