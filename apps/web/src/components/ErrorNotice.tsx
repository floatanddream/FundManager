import { Alert } from '@/components/ui/alert'
import { CircleAlert, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** 使用警报语义提示请求失败，调用方提供重试动作时显示入口。 */
export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
    return (
        <Alert variant="destructive" className="notice notice-error">
            <CircleAlert aria-hidden="true" size={18} />
            <span>{message}</span>
            {onRetry ? (
                <Button variant="ghost" size="sm" onClick={onRetry}>
                    <RefreshCw aria-hidden="true" />
                    重试
                </Button>
            ) : null}
        </Alert>
    )
}
