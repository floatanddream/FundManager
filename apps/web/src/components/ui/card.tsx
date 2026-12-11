import type { HTMLAttributes } from 'react'
import { cn } from 'cn'

/** 为卡片的标题区和内容区提供统一的容器样式。 */
function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="card"
            className={cn('bg-card text-card-foreground flex flex-col gap-6 rounded-xl border py-6 shadow-sm', className)}
            {...props}
        />
    )
}

/** 将标题和相关操作放在卡片顶部的同一布局区。 */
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

/** 统一卡片标题的视觉层级，使用者可传入标题元素支持的属性。 */
function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
    return (
        <h3
            data-slot="card-title"
            className={cn('leading-none font-semibold', className)}
            {...props}
        />
    )
}

/** 为卡片正文保留统一的内边距和布局。 */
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
