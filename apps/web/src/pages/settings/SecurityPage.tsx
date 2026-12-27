import { useState, type FormEvent } from 'react'
import { KeyRound, ShieldCheck } from 'lucide-react'
import { PasswordInput } from '@/components/PasswordInput'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { validPassword } from '@/lib/auth-validation'
import { useChangePassword } from '@/queries/auth'

/** 修改密码会撤销所有设备的会话，成功后由会话管理返回登录页。 */
export function SecurityPage() {
    const [currentPassword, setCurrentPassword] = useState('')
    const [newPassword, setNewPassword] = useState('')
    const [confirmation, setConfirmation] = useState('')
    const [error, setError] = useState('')
    const change = useChangePassword()

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setError('')
        if (!validPassword(newPassword)) {
            setError('新密码需为 15～128 个字符')
            return
        }
        if (newPassword !== confirmation) {
            setError('两次输入的新密码不一致')
            return
        }
        if (newPassword === currentPassword) {
            setError('新密码不能与当前密码相同')
            return
        }
        try {
            await change.mutateAsync({ currentPassword, newPassword })
            setCurrentPassword('')
            setNewPassword('')
            setConfirmation('')
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : '修改密码失败')
        }
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><ShieldCheck aria-hidden="true" size={18} />账号安全</CardTitle>
            </CardHeader>
            <CardContent>
                <form onSubmit={save} className="space-y-5">
                    <div className="space-y-2">
                        <Label htmlFor="settings-current-password">当前密码</Label>
                        <div className="max-w-md">
                            <PasswordInput id="settings-current-password" autoComplete="current-password" value={currentPassword}
                                onChange={(event) => setCurrentPassword(event.target.value)} required />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="settings-new-password">新密码</Label>
                        <div className="max-w-md">
                            <PasswordInput id="settings-new-password" autoComplete="new-password" value={newPassword}
                                onChange={(event) => setNewPassword(event.target.value)} required />
                        </div>
                        <p className="text-sm text-muted-foreground">使用 15～128 个字符，可包含中文和空格。</p>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="settings-confirm-password">确认新密码</Label>
                        <div className="max-w-md">
                            <PasswordInput id="settings-confirm-password" autoComplete="new-password" value={confirmation}
                                onChange={(event) => setConfirmation(event.target.value)} required />
                        </div>
                    </div>
                    <p className="text-sm text-muted-foreground">修改成功后，所有设备都需要重新登录。</p>
                    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                    <Button type="submit" disabled={change.isPending}>
                        <KeyRound aria-hidden="true" />{change.isPending ? '修改中…' : '修改密码'}
                    </Button>
                </form>
            </CardContent>
        </Card>
    )
}
