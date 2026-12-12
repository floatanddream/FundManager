export interface ApiResponse<T> {
    code: number;    //与 HTTP 响应一致的状态码(必填)

    errorCode: string | null;    //稳定的错误标识，成功响应为空(必填)

    data: T;    //接口返回的业务数据(必填)

    msg: string;    //具体操作结果或错误说明(必填)
}

export interface ApiSuccess<T> extends ApiResponse<T> {
    code: number;    //2xx HTTP 状态码(必填)

    errorCode: null;    //成功响应无错误标识(必填)
}

export interface ApiErrorResponse extends ApiResponse<null> {
    code: number;    //4xx 或 5xx HTTP 状态码(必填)

    errorCode: string;    //稳定的错误标识(必填)
}
