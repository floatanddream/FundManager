import { useState, type FormEvent } from 'react'
import type { AuthSession } from '@fundmanager/contracts'
import { UserPlus } from 'lucide-react'
import { register } from '@/api/auth'
import { navigate } from '@/app/routes'
import { PasswordInput } from '@/components/PasswordInput'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { validNickname, validPassword, validUsername } from '@/lib/auth-validation'
import { AuthLayout } from './AuthLayout'

/** 注册成功后使用服务端创建的会话进入账本。 */
export function RegisterPage({ onSuccess }: { onSuccess: (session: AuthSession) => void }) {
    const [username, setUsername] = useState('')
    const [nickname, setNickname] = useState('')
    const [password, setPassword] = useState('')
    const [confirmation, setConfirmation] = useState('')
    const [pending, setPending] = useState(false)
    const [error, setError] = useState('')

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (pending) return
        if (!validUsername(username)) return setError('用户名须为 4～32 位英文字母、数字或下划线')
        if (!validNickname(nickname)) return setError('昵称不能超过 32 个字符')
        if (!validPassword(password)) return setError('密码须为 15～128 个字符')
        if (password !== confirmation) return setError('两次输入的密码不一致')
        setPending(true)
        setError('')
        try {
            const session = await register({ username: username.trim(), nickname: nickname.trim() || undefined, password })
            onSuccess(session)
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : '注册失败，请稍后重试')
        } finally {
            setPending(false)
        }
    }

    return (
        <AuthLayout title="创建账号" description="注册后将获得独立的空账本。">
            <form className="flex flex-col gap-5" onSubmit={submit}>
                <Field>
                    <FieldLabel htmlFor="register-username">用户名</FieldLabel>
                    <Input id="register-username" autoComplete="username" value={username} required disabled={pending}
                        placeholder="4～32 位英文字母、数字或下划线" onChange={event => setUsername(event.target.value)} />
                </Field>
                <Field>
                    <FieldLabel htmlFor="register-nickname">昵称（选填）</FieldLabel>
                    <Input id="register-nickname" value={nickname} disabled={pending} placeholder="默认使用用户名"
                        onChange={event => setNickname(event.target.value)} />
                </Field>
                <Field>
                    <FieldLabel htmlFor="register-password">密码</FieldLabel>
                    <PasswordInput id="register-password" autoComplete="new-password" value={password} required
                        disabled={pending} placeholder="15～128 个字符" onChange={event => setPassword(event.target.value)} />
                </Field>
                <Field>
                    <FieldLabel htmlFor="register-confirmation">确认密码</FieldLabel>
                    <PasswordInput id="register-confirmation" autoComplete="new-password" value={confirmation} required
                        disabled={pending} placeholder="再次输入密码" onChange={event => setConfirmation(event.target.value)} />
                </Field>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <Button type="submit" size="lg" className="w-full" disabled={pending}>
                    <UserPlus aria-hidden="true" />{pending ? '正在创建…' : '创建账号'}
                </Button>
                <div className="text-center text-sm text-muted-foreground">
                    已有账号？<Button type="button" variant="link" className="px-1"
                        onClick={() => navigate({ page: 'login' })}>返回登录</Button>
                </div>
            </form>
        </AuthLayout>
    )
}
