import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { emptyLedgerFilters, type LedgerFilterState } from '@/lib/ledger-filters'

/** 用基金名称、类型、状态和日期范围筛选交易列表，并提供一键重置。 */
export function LedgerFilters({ value, onChange, showFund = true }: {
    value: LedgerFilterState

    onChange: (value: LedgerFilterState) => void

    showFund?: boolean
}) {
    const update = (field: keyof LedgerFilterState, fieldValue: string) => (
        onChange({ ...value, [field]: fieldValue })
    )

    return (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
            {showFund ? <div className="search-field small-search min-w-52">
                <Input
                    aria-label="按基金名称或代码筛选"
                    value={value.query}
                    onChange={(event) => update('query', event.target.value)}
                    placeholder="基金名称或代码"
                />
            </div> : null}
            <label className="form-field min-w-36">
                <span>交易类型</span>
                <NativeSelect aria-label="按交易类型筛选" value={value.type}
                    onChange={(event) => update('type', event.target.value)}>
                    <option value="all">全部类型</option>
                    <option value="buy">申购</option>
                    <option value="sell">赎回</option>
                    <option value="cash_dividend">现金分红</option>
                    <option value="dividend_reinvestment">红利再投</option>
                </NativeSelect>
            </label>
            <label className="form-field min-w-36">
                <span>交易状态</span>
                <NativeSelect aria-label="按交易状态筛选" value={value.status}
                    onChange={(event) => update('status', event.target.value)}>
                    <option value="all">全部状态</option>
                    <option value="pending">待确认</option>
                    <option value="confirmed">已确认</option>
                    <option value="awaiting_settlement">待到账</option>
                    <option value="settled">已到账</option>
                    <option value="cancelled">已撤销</option>
                    <option value="voided">已作废</option>
                </NativeSelect>
            </label>
            <label className="form-field min-w-40"><span>开始日期</span>
                <Input aria-label="开始日期" type="date" value={value.from} max={value.to || undefined}
                    onChange={(event) => update('from', event.target.value)} />
            </label>
            <label className="form-field min-w-40"><span>结束日期</span>
                <Input aria-label="结束日期" type="date" value={value.to} min={value.from || undefined}
                    onChange={(event) => update('to', event.target.value)} />
            </label>
            <Button type="button" variant="outline" onClick={() => onChange(emptyLedgerFilters)}>重置</Button>
        </div>
    )
}
