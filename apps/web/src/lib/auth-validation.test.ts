import { expect, test } from 'vitest'
import { validNickname, validPassword, validUsername } from './auth-validation'

test('注册校验允许中文和空格密码，并按码点计算昵称长度', () => {
    expect(validUsername(' user_123 ')).toBe(true)
    expect(validUsername('用户名')).toBe(false)
    expect(validPassword('这是一个包含空格 的登录密码示例')).toBe(true)
    expect(validPassword('短密码')).toBe(false)
    expect(validNickname('')).toBe(true)
    expect(validNickname('🌟'.repeat(32))).toBe(true)
    expect(validNickname('🌟'.repeat(33))).toBe(false)
})
