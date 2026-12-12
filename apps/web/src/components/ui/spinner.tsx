import { cn } from "cn"

import { Loader2Icon } from "lucide-react"

/** 为异步操作提供可朗读的加载反馈。 */
export function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
    return (
        <Loader2Icon
            data-slot="spinner"
            role="status"
            aria-label="加载中"
            className={cn("size-4 animate-spin", className)}
            {...props}
        />
    )
}
