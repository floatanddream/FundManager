# 基金净值采集器

通过 AKShare 查询最新和历史确认单位净值，从天天基金公开接口读取盘中估值，并根据上交所年度通知生成已公告年份的交易日历。Fastify 将确认净值和盘中估值分别保存到 `fund_navs` 和 `fund_intraday_estimates`。

`GET /v1/funds/001577/nav-history?startDate=2026-12-07&endDate=2026-12-11` 返回按日期升序排列的 `navs`。起止日期均必填且包含当天，每项包含 `fundCode`、`navDate` 和 `nav`。区间无净值时返回空数组，上游请求失败时返回 HTTP 502。

`GET /v1/funds/001577/performance` 返回基金完整历史走势，`points` 按日期升序排列。每项包含单位净值 `nav`、累计净值 `cumulativeNav` 和平台日增长率 `changePercent`（百分数）；上游未提供累计净值或日增长率时对应字段为 `null`。上游请求失败时返回 HTTP 502。

## 本机开发

在 `apps/fund-collector/` 使用 Python 3.12 和 uv 管理虚拟环境。如果已有 `.venv`，可以直接安装依赖。

```powershell
uv venv .venv --python 3.12
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
uv run --python .venv\Scripts\python.exe waitress-serve --listen=127.0.0.1:8000 app:app
```

使用 Flask 进程内客户端执行离线测试。

```powershell
uv run --offline --python .venv\Scripts\python.exe python -B -m unittest -v
```

采集器由开发者启动。`GET http://127.0.0.1:8000/v1/funds/001557/confirmed-nav` 返回 `quote`，其中 `fundCode` 为基金代码，`navDate` 为净值日期，`nav` 为单位净值。无可用净值时返回 `quote: null`，上游请求失败时返回 HTTP 502。

`GET /v1/funds/{基金代码}/intraday-estimate` 返回 `estimate`。`tradeDate` 是上游 `GZTIME` 的北京时间日期，`estimatedAt` 是同一时刻的 UTC 表示。`nav` 对应 `GSZ`，`changePercent` 对应 `GSZZL`。接口使用天天基金 H5 的 `FundValuationLast`。2026-12-12 抽检时，`001557` 返回上一交易日的估值，`001577` 返回 `estimate: null`。

`GET /v1/market/trading-days?start=2026-01-01&end=2026-12-31` 返回 `{"dates":["YYYY-MM-DD"]}`。当前日历由上交所已发布的 2025、2026 年休市安排生成，周一至周五扣除公告休市日期；请求范围跨越尚未录入的年份时返回 HTTP 503，不会按普通工作日推算。

交易日历来源：[上交所 2025 年休市安排](https://www.sse.com.cn/disclosure/dealinstruc/closed/c/c_20241223_10767110.shtml)、[上交所 2026 年休市安排](https://www.sse.com.cn/disclosure/dealinstruc/closed/c/c_20251222_10802510.shtml)。

Fastify 的配置和手动同步命令见[开发说明](../../docs/monorepo.md#手动同步确认净值)。

## 容器部署

本机使用虚拟环境即可。需要以容器部署时，可在仓库根目录执行以下命令。

```powershell
docker build -t fundmanager-fund-collector apps/fund-collector
docker run --rm -p 127.0.0.1:8000:8000 fundmanager-fund-collector
```

Fastify 和采集器同在容器网络时，使用采集器的内部主机名配置 `FUND_NAV_COLLECTOR_URL`。采集接口用于本机或内部网络。
