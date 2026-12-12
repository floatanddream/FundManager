import { useState } from 'react'
import { Search, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { Field, FieldLabel } from '@/components/ui/field'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { emptyLedgerFilters, type LedgerFilterState } from '@/lib/ledger-filters'

const typeOptions = {
    all: '全部类型',
    buy: '申购',
    sell: '赎回',
    cash_dividend: '现金分红',
    dividend_reinvestment: '红利再投',
}

const statusOptions = {
    all: '全部状态',
    pending: '待确认',
    confirmed: '已确认',
    awaiting_settlement: '待到账',
    settled: '已到账',
    cancelled: '已撤销',
    voided: '已作废',
}

/** 用基金名称、类型、状态和日期范围筛选交易列表，并提供一键重置。 */
export function LedgerFilters({ value, onChange, showFund = true }: {
    value: LedgerFilterState

    onChange: (value: LedgerFilterState) => void

    showFund?: boolean
}) {
    const [open, setOpen] = useState(false)
    const count = [value.type !== 'all', value.status !== 'all', value.from, value.to].filter(Boolean).length
    const update = (field: keyof LedgerFilterState, fieldValue: string) => (
        onChange({ ...value, [field]: fieldValue })
    )

    return (
        <Collapsible open={open} onOpenChange={setOpen} className="flex flex-wrap items-center gap-3">
            {showFund ? <div className="search-field small-search min-w-52">
                <Search aria-hidden="true" size={16} />
                <Input
                    aria-label="按基金名称或代码筛选"
                    value={value.query}
                    onChange={(event) => update('query', event.target.value)}
                    placeholder="基金名称或代码"
                />
            </div> : null}
            <CollapsibleTrigger render={<Button variant="outline" />}>
                <SlidersHorizontal aria-hidden="true" />
                交易筛选{count > 0 ? ` · ${count}` : ''}
            </CollapsibleTrigger>
            {(count > 0 || value.query) && (
                <Button variant="ghost" onClick={() => onChange(emptyLedgerFilters)}>重置</Button>
            )}
            <CollapsibleContent className="grid w-full gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field>
                    <FieldLabel>交易类型</FieldLabel>
                    <Select items={typeOptions} value={value.type} onValueChange={(next) => { if (next) update('type', next) }}>
                        <SelectTrigger aria-label="按交易类型筛选"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {Object.entries(typeOptions).map(([key, label]) => (
                                <SelectItem key={key} value={key}>{label}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </Field>
                <Field>
                    <FieldLabel>交易状态</FieldLabel>
                    <Select items={statusOptions} value={value.status} onValueChange={(next) => { if (next) update('status', next) }}>
                        <SelectTrigger aria-label="按交易状态筛选"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {Object.entries(statusOptions).map(([key, label]) => (
                                <SelectItem key={key} value={key}>{label}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </Field>
                <Field>
                    <FieldLabel>开始日期</FieldLabel>
                    <DatePicker label="开始日期" value={value.from} max={value.to} clearable onChange={(date) => update('from', date)} />
                </Field>
                <Field>
                    <FieldLabel>结束日期</FieldLabel>
                    <DatePicker label="结束日期" value={value.to} min={value.from} clearable onChange={(date) => update('to', date)} />
                </Field>
            </CollapsibleContent>
        </Collapsible>
    )
}
