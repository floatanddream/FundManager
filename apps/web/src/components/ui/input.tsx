import type { InputHTMLAttributes } from 'react'
import { cn } from 'cn'

/** 保留原生输入类型、校验和辅助属性，并统一输入控件样式。 */
function Input({ className, type, ...props }: InputHTMLAttributes<HTMLInputElement>) {
    return (
        <input
            type={type}
            data-slot="input"
            className={cn(
                [
                    'file:text-foreground placeholder:text-muted-foreground selection:bg-primary',
                    'selection:text-primary-foreground dark:bg-input/30 border-input h-9 w-full min-w-0',
                    'rounded-lg border bg-transparent px-3 py-1 text-sm shadow-xs outline-none',
                    'transition-[color,box-shadow] file:inline-flex file:h-7 file:border-0',
                    'file:bg-transparent file:text-sm file:font-medium focus-visible:border-ring',
                    'focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none',
                    'disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive',
                    'aria-invalid:ring-3 aria-invalid:ring-destructive/20',
                    'dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
                ].join(' '),
                className,
            )}
            {...props}
        />
    )
}

export { Input }
