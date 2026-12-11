import type { HTMLAttributes } from 'react'
import { cn } from 'cn'

function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="card"
            className={cn('bg-card text-card-foreground flex flex-col gap-6 rounded-xl border py-6 shadow-sm', className)}
            {...props}
        />
    )
}

function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="card-header"
            className={cn(
                '@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-1.5 px-6',
                'has-data-[slot=card-action]:grid-cols-[1fr_auto] [.border-b]:pb-6',
                className,
            )}
            {...props}
        />
    )
}

function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
    return (
        <h3
            data-slot="card-title"
            className={cn('leading-none font-semibold', className)}
            {...props}
        />
    )
}

function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="card-content"
            className={cn('px-6', className)}
            {...props}
        />
    )
}

export { Card, CardContent, CardHeader, CardTitle }
