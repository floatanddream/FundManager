# FundManager 待办与验收

## 交付进度与六个阶段

截至 2026-12-12，阶段 1 本机记账验收和阶段 2 基金数据接入已完成。阶段 3 已完成分红和待确认交易，通过 41 项 Vitest 测试。阶段 2 的 6 项采集器测试此前已通过。

| 阶段 | 状态 |
| --- | --- |
| [1. 本机记账验收](01-local-ledger.md) | 已完成 |
| [2. 基金数据接入](02-fund-data.md) | 已完成 |
| [3. 补齐账本与资产页](03-ledger-and-assets.md) | 进行中 |
| [4. 基金查询与基金详情](04-fund-details.md) | 待开始 |
| [5. 持仓分析与预警](05-analysis-and-alerts.md) | 待开始 |
| [6. 发布与手机 App](06-release-and-mobile.md) | 待开始 |

本机启动命令与账本配置见[开发说明](../monorepo.md#本地命令)。完整需求见[系统功能文档](../initFeat.md)。

## 首版数据来源

AKShare 是免费安装的开源 Python 采集库。首版通过它读取天天基金和东方财富的公开数据，基金管理人披露的净值、分红公告和定期报告用于核对。电脑 Web 和手机 App 共用服务端整理后的数据。

| 数据 | 首版来源和用途 |
| --- | --- |
| 基金目录 | 天天基金，使用 `fund_name_em()` 获取基金代码、名称和类型。行业和概念检索可使用天天基金主题目录，组合穿透使用披露持仓。 |
| 确认净值与分红 | 天天基金，使用 `fund_open_fund_info_em()` 获取历史单位净值，结合分红记录处理收益。个人盈亏和两类确认净值预警由服务端结合用户账本计算。 |
| 基金披露持仓 | 天天基金，使用 `fund_portfolio_hold_em()` 获取按报告期披露的股票持仓。重仓股变化用可比报告期计算，资产分布及其他缺失字段可用基金定期报告核对。 |
| 场内 ETF 历史行情 | 东方财富，使用 `fund_etf_hist_em()` 读取成交行情，用于场内 ETF K 线。场外基金的历史走势使用确认净值。 |
| 盘中估值 | 东方财富 `FundValuationLast`，保存上游提供的估值时间、估算净值和涨跌幅。缺数据时显示「暂无盘中估值」。盘中曲线随阶段 3 的走势功能验收。 |
| 个人交易和持仓 | 来自用户录入或核对后的账单和截图导入。份额、成本、买卖标记和收益计算均从个人账本取数。 |

AKShare 的 MIT 许可证适用于库代码。数据使用权限见[阶段 6](06-release-and-mobile.md)。

[AKShare 官方仓库](https://github.com/akfamily/akshare) · [公募基金接口文档](https://akshare.akfamily.xyz/data/fund/fund_public.html) · [天天基金主题目录](https://fund.eastmoney.com/ztjj/default.html)
