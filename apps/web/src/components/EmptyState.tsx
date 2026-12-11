import { Wallet } from 'lucide-react'

/** 由页面分别提供空状态的标题和下一步说明。 */
export function EmptyState({ title, description }: { title: string; description: string }) {
    return (
        <div className="empty-state">
            <div className="empty-state-icon"><Wallet aria-hidden="true" /></div>
            <strong>{title}</strong>
            <span>{description}</span>
        </div>
    )
}
