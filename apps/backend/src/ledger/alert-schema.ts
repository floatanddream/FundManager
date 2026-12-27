const text = { type: 'string' }
const number = { type: 'number' }
const nullableNumber = { type: 'number', nullable: true }
const datedNav = {
    type: 'object', nullable: true, required: ['nav', 'navDate'], properties: { nav: number, navDate: text }
}
const estimate = {
    type: 'object', nullable: true, required: ['nav', 'estimatedAt'],
    properties: { nav: number, estimatedAt: text }
}

export const alertRuleSchema = {
    type: 'object',
    required: [
        'id', 'fundCode', 'fundName', 'condition', 'threshold', 'frequency', 'enabled',
        'baseline', 'effectiveAfter', 'createdAt', 'updatedAt', 'pauseReason'
    ],
    properties: {
        id: text, fundCode: text, fundName: text, condition: text, threshold: number, frequency: text, enabled: { type: 'boolean' },
        baseline: estimate, effectiveAfter: text, createdAt: text, updatedAt: text, pauseReason: { type: 'string', nullable: true }
    }
}

export const alertSummarySchema = {
    type: 'object',
    required: [
        'fundCode', 'fundName', 'intradaySupported', 'estimateStatus', 'estimate',
        'dailyChangePercent', 'previousNav', 'confirmedNav', 'position', 'rules'
    ],
    properties: {
        fundCode: text, fundName: text, estimateStatus: text, estimate, dailyChangePercent: nullableNumber,
        intradaySupported: { type: 'boolean' }, previousNav: datedNav, confirmedNav: datedNav,
        position: {
            type: 'object', nullable: true, required: ['shares', 'value', 'cost', 'returnPercent'],
            properties: { shares: number, value: nullableNumber, cost: number, returnPercent: nullableNumber }
        },
        rules: { type: 'array', items: alertRuleSchema }
    }
}
