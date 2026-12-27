import { useState, type FormEvent } from 'react'
import type { AuthSession } from '@fundmanager/contracts'
import { LogIn } from 'lucide-react'
import { login } from '@/api/auth'
import { navigate } from '@/app/routes'
import { PasswordInput } from '@/components/PasswordInput'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { AuthLayout } from './AuthLayout'

/** 登录成功后交给应用恢复账本，凭证由服务端 Cookie 保存。 */
export function LoginPage({ allowRegistration, onSuccess, notice }: {
    allowRegistration: boolean

    onSuccess: (session: AuthSession) => void

    notice?: string
}) {
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [remember, setRemember] = useState(false)
    const [pending, setPending] = useState(false)
    const [error, setError] = useState('')

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (pending) return
        setPending(true)
        setError('')
        try {
            const session = await login({ username: username.trim(), password, rememberMe: remember })
            onSuccess(session)
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : '登录失败，请稍后重试')
        } finally {
            setPending(false)
        }
    }

    return (
        <AuthLayout title="登录账号" description="登录后查看和管理你的基金账本。">
            <form className="flex flex-col gap-5" onSubmit={submit}>
                <Field>
                    <FieldLabel htmlFor="login-username">用户名</FieldLabel>
                    <Input id="login-username" autoComplete="username" value={username} required disabled={pending}
                        placeholder="请输入用户名" onChange={event => setUsername(event.target.value)} />
                </Field>
                <Field>
                    <FieldLabel htmlFor="login-password">密码</FieldLabel>
                    <PasswordInput id="login-password" autoComplete="current-password" value={password} required
                        disabled={pending} placeholder="请输入密码" onChange={event => setPassword(event.target.value)} />
                </Field>
                <div className="flex items-center gap-2">
                    <Switch id="remember-login" checked={remember} disabled={pending} onCheckedChange={setRemember} />
                    <Label htmlFor="remember-login">记住我</Label>
                </div>
                {(error || notice) && <p role={error ? 'alert' : 'status'} className={error
                    ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>{error || notice}</p>}
                <Button type="submit" size="lg" className="w-full" disabled={pending}>
                    <LogIn aria-hidden="true" />{pending ? '正在登录…' : '登录'}
                </Button>
                {allowRegistration && <div className="text-center text-sm text-muted-foreground">
                    还没有账号？<Button type="button" variant="link" className="px-1"
                        onClick={() => navigate({ page: 'register' })}>注册账号</Button>
                </div>}
            </form>
        </AuthLayout>
    )
}
