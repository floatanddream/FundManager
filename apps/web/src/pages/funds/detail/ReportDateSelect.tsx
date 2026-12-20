import { CalendarDays } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatDate } from '@/lib/format'

/** 每个披露面板只提供实际可查的报告期，按接口给出的日期倒序展示。 */
export function ReportDateSelect({ label, rows, value, onChange }: {
    label: string    //所属面板的报告期名称(必填)

    rows: { reportDate: string }[]    //可用报告期(必填)

    value: string    //当前报告日(必填)

    onChange: (day: string) => void    //仅更新当前面板的报告期(必填)
}) {
    const items = rows.map(({ reportDate }) => ({ value: reportDate, label: formatDate(reportDate) }))
    return (
        <Select items={items} value={value} onValueChange={(day) => { if (day) onChange(day) }}>
            <SelectTrigger className="w-40" aria-label={label}>
                <CalendarDays aria-hidden /><SelectValue />
            </SelectTrigger>
            <SelectContent>
                {items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
            </SelectContent>
        </Select>
    )
}
