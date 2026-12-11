import { Radio } from '@base-ui/react/radio'
import { RadioGroup as RadioGroupPrimitive } from '@base-ui/react/radio-group'
import { cn } from 'cn'

/** 沿用 Base UI 的单选分组和键盘操作，支持受控选中值。 */
function RadioGroup({ className, ...props }: RadioGroupPrimitive.Props) {
    return (
        <RadioGroupPrimitive
            data-slot="radio-group"
            className={cn('grid gap-3', className)}
            {...props}
        />
    )
}

/** 由所在单选组管理选中值，并根据选中状态显示指示点。 */
function RadioGroupItem({ className, ...props }: Radio.Root.Props) {
    return (
        <Radio.Root
            data-slot="radio-group-item"
            className={cn(
                [
                    'flex size-4 shrink-0 items-center justify-center rounded-full border border-input',
                    'bg-background text-primary shadow-xs outline-none transition-colors',
                    'data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground',
                    'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
                    'disabled:pointer-events-none disabled:opacity-50',
                ].join(' '),
                className,
            )}
            {...props}
        >
            <Radio.Indicator
                className={cn(
                    'flex size-full items-center justify-center data-unchecked:hidden',
                    'before:size-1.5 before:rounded-full before:bg-current',
                )}
            />
        </Radio.Root>
    )
}

export { RadioGroup, RadioGroupItem }
