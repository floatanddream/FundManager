import { Coins, Minus, Plus, Repeat2 } from 'lucide-react'

// 交易录入和持仓快捷入口保持相同的顺序与图标。
export const tradeOptions = [
    { type: 'buy', icon: Plus },
    { type: 'sell', icon: Minus },
    { type: 'cash_dividend', icon: Coins },
    { type: 'dividend_reinvestment', icon: Repeat2 },
] as const
