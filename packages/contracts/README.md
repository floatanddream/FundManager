# @fundmanager/contracts

> 前后端共用的接口契约与业务类型。**只有类型，没有运行时代码**，不发包、不构建。

后端 Fastify 用它约束响应结构，前端用它约束请求参数和渲染数据。改一个字段，两边同时报类型错，比对着 JSON 猜字段靠谱。

## 用法

包名 `@fundmanager/contracts`，通过 pnpm workspace 直接引用源码：

```ts
import type { ApiResponse, PositionResponse, ProfitTrendQuery } from '@fundmanager/contracts'

// 错误：这个包没有运行时导出
// import { PositionResponse } from '@fundmanager/contracts'
```

`package.json` 的 `exports` 只暴露 `types`，指向 `src/index.ts`。因此**必须用 `import type`**（或 `import { type X }`）；写成值导入会在运行时报模块找不到——因为没有编译产物，也没有 `main` 字段。

没有构建脚本，改了类型立即生效；后端 `build:ts`、前端 `tsc -b` 会各自检查。

## 文件一览

| 文件 | 内容 |
| --- | --- |
| `alert-events.ts` | 预警 SSE 事件流：`AlertStreamEvent` |
| `alert-notifications.ts` | 通知历史：`AlertNotification`、`AlertHistoryQuery/Response`、`AlertUnreadResponse` |
| `alerts.ts` | 预警规则：`AlertCondition`、`AlertFrequency`、`AlertPauseReason`、`AlertBaseline`、`CreateAlertRuleRequest`、`UpdateAlertRuleRequest`、`AlertRuleResponse`；监测范围 `AlertFundSummary`、`AlertRefreshResponse`、`AlertPositionSummary`、`DeleteAlertRuleResponse` |
| `api.ts` | 统一响应信封：`ApiResponse<T>`、`ApiSuccess<T>`、`ApiErrorResponse`（`code` / `errorCode` / `data` / `msg`） |
| `asset-analysis.ts` | 当前持仓区间分析。仅 `ready` 返回收益率、回撤、区间总盈亏、现金流合计（`AnalysisCashFlow`）和基金贡献明细（`FundContribution`）；`AssetAnalysisIssue` 说明未就绪的原因。覆盖率另取行业接口的 `full` 视图 |
| `asset-overlap.ts` | 重叠持股：`OverlapView`、`OverlapFund`、`OverlapStock`、`OverlapContribution`、`UnmatchedReason`、`AssetOverlapQuery/Response` |
| `auth.ts` | 账号与会话：`AuthMode`（`legacy` / `account`）、`AuthUser`、`AuthDevice`、`AuthSession`、`AuthConfig`、`AuthErrorCode`，以及注册、登录、改资料、改密码、撤销设备的请求与响应 |
| `dca.ts` | 定投模拟：`DcaFrequency`、`FundDcaRequest/Point/Response` |
| `fund-analysis.ts` | 基准对比与回撤：`FundIndex`、`FundIndicesResponse`、`FundComparisonQuery/Response`、`ComparisonPoint`、`DrawdownPoint`、`DrawdownSummary`、`FundDrawdownResponse` |
| `fund-detail.ts` | 基金详情：`FundProfileDetails`、`FundProfileStatus`、`FundDetailResponse`、`ReturnPeriod`、`FundReturnsResponse` |
| `fund-disclosure.ts` | 披露汇总：`AllocationSummary`、`IndustrySummary`、`TopHoldingsSummary`、`FundDisclosureResponse` |
| `fund-history.ts` | 历史净值与 ETF 日线：`FundNavHistoryQuery/Response`、`FundKlinesQuery/Response`、`EtfMarket`、`BarSource`、`HistoryStatus`、`Dividend`、`Split`、`PublicEvents`、`FundEventsResponse` |
| `fund-portfolio.ts` | 披露持仓：`PortfolioAllocation`、`PortfolioStock`、`StockReport`、`FundPortfolioResponse` |
| `funds.ts` | 基金名称与全市场目录：`FundNameResponse`、`FundListQuery`、`FundListItem`、`FundListResponse`、`FundFilterTag`、`FundFiltersResponse` |
| `industries.ts` | 行业分布与资产配置：`IndustryView`（`full` / `compact`）、`IndustryReport`、`FundIndustriesResponse`（单只基金）、`AssetIndustriesResponse`（组合折算与覆盖率）、`AllocationResponse` |
| `index.ts` | 统一出口，转发其余 19 个类型文件 |
| `ledger.ts` | 交易与持仓：`CreateTradeRequest` 四类联合（申购/赎回、现金分红、红利再投）、`TradeResponse`、`TradeListItem`、`EditTradeRequest`、`TradeVersionRequest`、`AssetSummaryResponse`、`PositionResponse`、`PositionDetailResponse`、`ReconciliationRow`、`TradeRevision`、`ProfitHistoryQuery/Row/Response` |
| `profit-trend.ts` | 走势查询：`TrendPeriod`（today/1w/1m/3m/1y/all/custom）、`TrendInterval`（day/week/month/year）、`ProfitTrendQuery/Point/Response`；基金公开走势 `FundPeriod`、`FundPerformanceQuery/Response`、`FundNavPoint`；盘中回看 `IntradayHistoryPoint/Response` |
| `trade-markers.ts` | 买卖标记：`TradeMarker`、`TradeMarkersResponse`，供走势图打点 |
| `trade-orders.ts` | 待确认交易：`CreateTradeOrderRequest`、`ConfirmTradeOrderRequest`、`TradeOrderResponse` |

## 单位与格式约定

写新类型时按现有口径来，别自创：

- **金额**：单位元，`number`。后端内部以「分」为整数运算（`ledger/calculations.ts`），接口输出时换算回元并保留两位小数。
- **份额**：单位份，`number`，保留四位小数。
- **净值**：单位元，四位小数。
- **百分比**：按**百分点**表示，`10` 就是 10%，不是 0.1。
- **日期**：`YYYY-MM-DD` 的日历日期字符串，不带时区。
- **时间戳**：ISO 8601 UTC 字符串（如 `2026-12-12T02:35:00.000Z`），北京时间只在展示层转换。
- **可空**：上游可能缺的字段显式写 `null` 而不是可选，避免前端把「没取到」和「字段不存在」混为一谈。

字段注释里标了 `(必填)` / `(非必填)`，含义是该字段在 JSON 中是否一定出现。

## 改动流程

1. 先改这个包里的类型（它是唯一事实来源）。
2. 后端 `pnpm --filter backend typecheck:test` 与前端 `pnpm build` 会指出所有受影响的位置。
3. 同步更新对应的接口说明：后端 [README](../../apps/backend/README.md)、采集器 [README](../../apps/fund-collector/README.md)。
4. 类型里带业务口径时（覆盖率、折算金额），把口径写进注释，别只写字段名。

## 注意

- 这个包**不做 JSON Schema / Zod 校验**，运行时参数校验在 Fastify 路由里用 `schema` 完成。契约负责「编译期对齐」，路由 schema 负责「运行时拒绝」。两者不一致时以路由为准，并回来修类型。
- 新增导出请加到 `src/index.ts`，保持单一入口；不要让使用方深入 `@fundmanager/contracts/src/xxx`。
