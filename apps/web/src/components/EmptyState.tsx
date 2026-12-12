import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia } from '@/components/ui/empty'
import { Wallet } from 'lucide-react'

/** 由页面分别提供空状态的标题和下一步说明。 */
export function EmptyState({ title, description }: { title: string; description: string }) {
    return (
        <Empty className="min-h-48">
            <EmptyHeader>
                <EmptyMedia variant="icon"><Wallet aria-hidden="true" /></EmptyMedia>
                <EmptyTitle>{title}</EmptyTitle>
                <EmptyDescription>{description}</EmptyDescription>
            </EmptyHeader>
        </Empty>
    )
}
