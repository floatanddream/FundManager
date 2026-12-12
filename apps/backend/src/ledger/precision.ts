/** 按十进制位数校验金额、份额和净值，兼容科学计数法。 */
export function hasAtMostDecimals(value: number, maximumDecimals: number): boolean {
    const [mantissa = '', exponentText] = value.toString().toLowerCase().split('e')
    const decimalPlaces = mantissa.split('.')[1]?.length ?? 0
    const exponent = exponentText ? Number(exponentText) : 0

    return Math.max(0, decimalPlaces - exponent) <= maximumDecimals
}
