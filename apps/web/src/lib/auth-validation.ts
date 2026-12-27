/** 按 Unicode 码点校验，与服务端密码长度规则保持一致。 */
export function validPassword(password: string): boolean {
    const length = Array.from(password).length
    return length >= 15 && length <= 128
}

/** 用户名去除首尾空格后须符合服务端账号规则。 */
export function validUsername(username: string): boolean {
    return /^[a-zA-Z0-9_]{4,32}$/.test(username.trim())
}

/** 昵称可省略，填写时按 Unicode 码点校验长度。 */
export function validNickname(nickname: string): boolean {
    return Array.from(nickname.trim()).length <= 32
}
