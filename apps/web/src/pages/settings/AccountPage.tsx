import { useState, type FormEvent } from 'react'
import type { AuthUser } from '@fundmanager/contracts'
import { Save, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useUpdateProfile } from '@/queries/auth'

/** 昵称更新后由会话查询同步侧边栏资料。 */
export function AccountPage({ user }: { user: AuthUser }) {
    const [draft, setDraft] = useState<string | null>(null)
    const nickname = draft ?? user.nickname
    const [message, setMessage] = useState('')
    const update = useUpdateProfile()

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setMessage('')
        const value = nickname.trim()
        if (!value || Array.from(value).length > 32) {
            setMessage('昵称需为 1～32 个字符')
            return
        }
        try {
            await update.mutateAsync({ nickname: value })
            setDraft(null)
            setMessage('个人资料已更新')
        } catch (error) {
            setMessage(error instanceof Error ? error.message : '更新个人资料失败')
        }
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><UserRound aria-hidden="true" size={18} />个人资料</CardTitle>
            </CardHeader>
            <CardContent>
                <form onSubmit={save} className="space-y-5">
                    <div className="space-y-2">
                        <Label htmlFor="settings-username">用户名</Label>
                        <Input id="settings-username" value={user.username} readOnly className="max-w-md" />
                        <p className="text-sm text-muted-foreground">用户名用于登录，当前不可修改。</p>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="settings-nickname">昵称</Label>
                        <Input id="settings-nickname" value={nickname} disabled={update.isPending}
                            onChange={(event) => { setDraft(event.target.value); setMessage('') }} className="max-w-md" required />
                    </div>
                    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
                    <Button type="submit" disabled={update.isPending || nickname.trim() === user.nickname}>
                        <Save aria-hidden="true" />{update.isPending ? '保存中…' : '保存资料'}
                    </Button>
                </form>
            </CardContent>
        </Card>
    )
}
