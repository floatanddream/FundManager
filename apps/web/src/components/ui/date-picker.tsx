import { lazy, Suspense, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { Button } from './button'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { Skeleton } from './skeleton'

const Calendar = lazy(() => import('./calendar').then(({ Calendar }) => ({ default: Calendar })))

interface DateProps {
    id?: string    //关联字段标签(非必填)

    label?: string    //无外部标签时提供读屏名称(非必填)

    value: string    //本地日期，空字符串表示未选择(必填)

    min?: string    //最早可选日(非必填)

    max?: string    //最晚可选日(非必填)

    clearable?: boolean    //允许移除选填日期(非必填)

    onChange: (date: string) => void    //返回账本使用的年月日字符串(必填)
}

function parseDate(value: string) {
    return value ? new Date(value + 'T00:00:00') : undefined
}

function dateKey(date?: Date) {
    if (!date) return ''
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

/** 日期只按本地日历转换，避免使用 UTC 导致账本日期偏移。 */
export function DatePicker({ id, label, value, min, max, clearable, onChange }: DateProps) {
    const [open, setOpen] = useState(false)
    const selected = parseDate(value)

    function select(date: string) {
        onChange(date)
        setOpen(false)
    }

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger render={<Button id={id} type="button" variant="outline" className="h-9 justify-start font-normal" />}
                aria-label={label && `${label} ${value}`}>
                <CalendarDays aria-hidden="true" />{value || '选择日期'}
            </PopoverTrigger>
            <PopoverContent className="w-auto p-1" align="start">
                <Suspense fallback={<Skeleton className="h-64 w-60" />}>
                    <Calendar mode="single" selected={selected} defaultMonth={selected ?? parseDate(min || max || '')}
                        disabled={(day) => Boolean((min && dateKey(day) < min) || (max && dateKey(day) > max))}
                        required onSelect={(day) => select(dateKey(day))} autoFocus />
                </Suspense>
                {clearable && value && (
                    <Button type="button" variant="ghost" className="w-full" onClick={() => select('')}>清除日期</Button>
                )}
            </PopoverContent>
        </Popover>
    )
}

/** 起止日均选定后才允许外部表单应用日期，同一天可以同时作为起止日。 */
export function DateRangePicker({ start, end, max, onChange }: {
    start: string    //起始日，未选为空字符串(必填)

    end: string    //结束日，未选为空字符串(必填)

    max: string    //可选截止日(必填)

    onChange: (start: string, end: string) => void    //更新待应用范围(必填)
}) {
    const [open, setOpen] = useState(false)
    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger render={<Button type="button" variant="outline" className="text-xs" />}>
                <CalendarDays aria-hidden="true" />{start ? `${start} 至 ${end || '选择结束日'}` : '选择日期范围'}
            </PopoverTrigger>
            <PopoverContent className="w-auto p-1" align="start">
                <Suspense fallback={<Skeleton className="h-64 w-60" />}>
                    <Calendar mode="range" selected={{ from: parseDate(start), to: parseDate(end) }}
                        defaultMonth={parseDate(start || max)} disabled={{ after: parseDate(max)! }} autoFocus
                        onSelect={(_, day) => {
                            const next = dateKey(day)
                            if (!start || end) return onChange(next, '')
                            onChange(next < start ? next : start, next < start ? start : next)
                            setOpen(false)
                        }} />
                </Suspense>
            </PopoverContent>
        </Popover>
    )
}
