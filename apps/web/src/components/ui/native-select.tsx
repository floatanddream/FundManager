import type { SelectHTMLAttributes } from 'react'

/** 沿用 shadcn 控件边框、焦点和禁用状态的原生下拉框。 */
export function NativeSelect({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
    return (
        <select
            data-slot="native-select"
            className={[
                'h-9 min-w-36 rounded-lg border border-input bg-background px-3 text-sm shadow-xs outline-none',
                'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
                'disabled:pointer-events-none disabled:opacity-50',
                className,
            ].join(' ')}
            {...props}
        />
    )
}
