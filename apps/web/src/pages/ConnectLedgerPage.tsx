import { Label } from '@/components/ui/label'
import { useState, type FormEvent } from 'react'
import { Landmark, LockKeyhole, RefreshCw, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Input } from '@/components/ui/input'

/** 只有服务端账本校验通过后才完成连接，失败信息显示在令牌输入旁。 */
export function ConnectLedgerPage({ onConnect }: { onConnect: (token: string) => Promise<void> }) {
    const [tokenDraft, setTokenDraft] = useState('')
    const [connecting, setConnecting] = useState(false)
    const [connectionError, setConnectionError] = useState('')

    async function connectLedger(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const token = tokenDraft.trim()
        if (!token || connecting) {
            return
        }
        setConnecting(true)
        setConnectionError('')
        try {
            await onConnect(token)
        } catch (failure) {
            setConnectionError((failure as Error).message || '无法连接账本，请检查令牌和服务状态。')
        } finally {
            setConnecting(false)
        }
    }

    return (
        <main className="connect-screen">
            <Card className="connect-card">
                <CardHeader>
                    <div className="brand-mark"><Landmark aria-hidden="true" /></div>
                    <CardTitle>连接您的账本</CardTitle>
                    <p>输入服务端配置的个人访问令牌，开始查看交易与持仓。</p>
                </CardHeader>
                <CardContent>
                    <form className="connect-form" onSubmit={connectLedger}>
                        <Label htmlFor="ledger-token">访问令牌</Label>
                        <Input
                            id="ledger-token"
                            type="password"
                            autoComplete="current-password"
                            value={tokenDraft}
                            onChange={(event) => setTokenDraft(event.target.value)}
                            placeholder="输入个人访问令牌"
                            required
                        />
                        {connectionError ? <ErrorNotice message={connectionError} /> : null}
                        <Button type="submit" className="connect-button" disabled={connecting}>
                            {connecting ? <RefreshCw aria-hidden="true" className="spin" /> : <LockKeyhole aria-hidden="true" />}
                            {connecting ? '正在验证账本…' : '连接账本'}
                        </Button>
                        <span className="privacy-note">
                            <ShieldCheck aria-hidden="true" size={15} />
                            令牌仅保存在当前页面内存中
                        </span>
                    </form>
                </CardContent>
            </Card>
        </main>
    )
}
