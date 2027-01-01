# fund-collector

> FundManager 的数据采集器：向上游公开接口取确认净值、历史走势、基金目录与行情、指数与 ETF 名单、分红事件、披露持仓与行业配置、盘中估值和交易日历，整理成 Fastify 能直接入库的 JSON。

Python 3.12 + Flask + AKShare，另有 requests、beautifulsoup4 和 lxml 用于直连非 AKShare 覆盖的页面。**只读**，不写任何数据库；所有结果由后端二次校验后入库。采集器本身不缓存，缓存与重试策略在后端。

## 启动

在 `apps/fund-collector/` 下用 Python 3.12 与 uv 管理虚拟环境：

```powershell
uv venv .venv --python 3.12
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
uv run --python .venv\Scripts\python.exe waitress-serve --listen=127.0.0.1:8000 app:app
```

启动后把地址配给后端：`$env:FUND_NAV_COLLECTOR_URL = 'http://127.0.0.1:8000'`。后端在交易日 09:30–11:30、13:00–15:00 每 5 分钟取一次盘中估值，20:30 / 22:00 / 23:30 与次日 09:00 取确认净值，并回填持仓基金缺失的历史净值。

没有 uv 时用标准库建虚拟环境也能跑：

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\waitress-serve.exe --listen=127.0.0.1:8000 app:app
```

不启动采集器也能记账，只是没有自动净值；手工录入交易时仍需自己填成交净值。

## 接口

所有接口在 `/v1` 下，成功返回 200 + JSON，参数错误 400，上游数据格式错误 422，上游限流 429，临时不可用 503，其他上游请求失败 502。

| 接口 | 参数 | 返回 | 失败语义 |
| --- | --- | --- | --- |
| `GET /v1/funds/{code}/confirmed-nav` | — | `{ quote: { fundCode, navDate, nav } }`，无可用净值时 `quote: null` | 上游异常 502 |
| `GET /v1/funds/{code}/nav-history` | `startDate`、`endDate`（必填，含当天） | `{ navs: [{ fundCode, navDate, nav }] }`，按日期升序，区间无数据返回空数组 | 上游异常 502 |
| `GET /v1/funds/{code}/performance` | — | `{ points: [{ date, nav, cumulativeNav, changePercent }] }`，百分数按百分点给出，缺字段为 `null` | 上游异常 502 |
| `GET /v1/indices/{code}` | `start`、`end` 可选，包含首尾日 | `{ code, name, points: [{ date, close }] }`，六只股票指数取新浪，中证综合债取中证指数官网 | 不支持的代码 404，日期错误 400，上游异常 502 |
| `GET /v1/market/etfs` | — | `{ items: [{ fundCode, market }] }`，沪深 ETF 名单，市场为 SH 或 SZ | 名单不完整 422，缺交易日历 503 |
| `GET /v1/funds/{code}/events` | — | `{ fundCode, dividends, splits }`，每份分红以元计，折算比例保留原文 | 无公告返回空数组，缺少公告表 422 |
| `GET /v1/funds/{code}/klines` | `start`、`end` 含首尾日期，`source` 默认 eastmoney，sina 需传 `market=SH` 或 `SZ` | `{ fundCode, source, adjust, bars }`，不复权日线，volumeLots 按手（新浪份数除以 100），amount 按元 | 参数错误或未收盘区间 400，空行情 422，限流 429 |
| `GET /v1/funds/{code}/profile` | — | 基金全称、管理人、经理名单、成立日期、净资产规模（亿元）、规模报告日及基准原文 | 代码不匹配或缺全称返回 422 |
| `GET /v1/funds/{code}/profile/status` | — | 天天基金风险标签和交易状态列表，缺失字段为 null | 两项均缺失返回 422 |
| `GET /v1/funds/{code}/portfolio` | `overseas=1` 停用境内行业匹配 | 最近 12 期资产配置和同期持仓，`retryHoldings`、`retryIndustries` 分别标记持仓与行业重试 | 参数错误 400，资产配置请求失败 502 |
| `GET /v1/funds/{code}/industries` | — | `{ reportDate, industries: [{ name, weight }] }`，只保留最新报告期；暂无披露时 `reportDate: null` + 空数组 | 上游异常 502 |
| `GET /v1/funds/{code}/intraday-estimate` | — | `{ estimate: { fundCode, tradeDate, estimatedAt, nav, changePercent } }`，无估值时 `estimate: null` | 上游异常 502 |
| `POST /v1/funds/intraday-estimates` | JSON `{"fundCodes":["001577","011609"]}`，每批 1 至 50 个代码 | `estimates` 按基金代码返回单只估值或 `null` | 参数错误 400，上游异常 502 |
| `GET /v1/market/trading-days` | `start`、`end` | `{ dates: ["YYYY-MM-DD"] }` | 请求跨到尚未录入的年份时 **503** |
| `GET /v1/market/funds` | — | `{ items: [{ fundCode, fundName, fundType, pinyin, pinyinAbbr }] }` | 目录为空或字段无效 422；上游不可用按上方状态码返回 |
| `GET /v1/market/quotes/open` | — | `{ items: [{ fundCode, navDate, nav, cumulativeNav, dailyChangePercent }] }` | 开放式基金最新有效净值；无有效记录返回 422 |
| `GET /v1/market/quotes/exchange` | — | 同上 | 场内基金最新有效净值；无有效记录返回 422 |
| `GET /v1/market/quotes/ranking` | — | 同上 | 排行榜补充净值；净值和涨幅来自同一日期 |
| `GET /v1/market/tags` | — | `{ items: [{ tagCode, tagName, category }] }`，`category` 为 `industry` 或 `concept` | 上游目录为空或格式无效 422 |
| `GET /v1/market/tags/{tagCode}/funds` | `page` 默认 1；`pageSize` 默认 500，最大 500 | `{ tagCode, page, pageSize, total, fundCodes }` | 无效标签或分页参数 400；上游分页信息不匹配 422 |

示例：

```powershell
curl.exe -sS "http://127.0.0.1:8000/v1/funds/001577/nav-history?startDate=2026-12-07&endDate=2026-12-11"
curl.exe -sS "http://127.0.0.1:8000/v1/funds/001557/confirmed-nav"
curl.exe -sS "http://127.0.0.1:8000/v1/market/trading-days?start=2026-01-01&end=2026-12-31"
curl.exe -sS "http://127.0.0.1:8000/v1/market/funds"
curl.exe -sS "http://127.0.0.1:8000/v1/market/quotes/open"
curl.exe -sS "http://127.0.0.1:8000/v1/market/tags/BK000096/funds?page=1&pageSize=500"
```

## 数据来源

| 数据 | 来源 | 备注 |
| --- | --- | --- |
| 确认单位净值、历史净值、累计净值、日增长率 | AKShare `fund_open_fund_info_em`（天天基金） | 单位净值与累计净值可能不同口径，前端分开显示 |
| 基金行业配置 | AKShare `fund_portfolio_industry_allocation_em` | 只取最近两个年度中最新可用报告期，剔除「合计 / 总计 / 未分类 / 未知」等合计行 |
| 盘中估值 | 天天基金 H5 `FundValuationLast` | 字段 `GSZ` 为估算净值，`GSZZL` 为估算涨跌幅，`GZTIME` 为**北京时间**，接口统一转成 UTC 的 `estimatedAt` |
| 交易日历 | 上交所年度休市安排公告 | 周一至周五扣除公告休市日；**不按普通工作日推算未公告年份** |
| 全市场基金目录 | AKShare `fund_name_em`（天天基金） | 基金代码、简称、类型和拼音字段；过滤异常代码，并按已验证的全市场规模拒绝明显不完整的数据 |
| 开放式基金净值 | AKShare `fund_open_nav_em`（天天基金） | 每只基金只保留最新有效单位净值；如回退到较早净值日期，不关联较新的日涨幅；拒绝明显不完整的全市场响应 |
| 场内基金净值 | AKShare `fund_exchange_nav_em`（天天基金） | 每只基金只保留最新有效单位净值和同源涨幅；拒绝明显不完整的全市场响应 |
| 排行补充净值 | AKShare `fund_open_fund_rank_em`（天天基金） | 单位净值、累计净值和日涨幅从同一条排行记录读取，避免日期错配；拒绝明显不完整的全市场响应 |
| 行业和概念标签 | 天天基金 `ZTJJ` 接口 | 校验业务错误码与分页回显；异常或不完整响应不可视为成功空结果 |

交易日历来源：[上交所 2025 年休市安排](https://www.sse.com.cn/disclosure/dealinstruc/closed/c/c_20241223_10767110.shtml)、[上交所 2026 年休市安排](https://www.sse.com.cn/disclosure/dealinstruc/closed/c/c_20251222_10802510.shtml)。

## 实测过的坑

- **盘中估值不是每只基金都有**。2026-12-12 抽检：`001557` 返回的是上一交易日的估值，`001577` 直接 `estimate: null`。所以后端按「当日是否有估值点」决定画不画盘中曲线，缺数据就显示「暂无盘中估值」，不拿确认净值凑。
- **行业接口在未披露年份会抛异常**。AKShare 对无数据年份只生成序号列，直接设列名会 `Length mismatch`，代码据此跳过并回退上一年，而不是当上游故障返回 502。
- **交易日历按年份硬编码**。新一年公告未出时请求会 503，后端的自动任务会等日历补齐；这是有意的，宁可少采一轮也不要按错的日子算净值日。
- **上游失败不一定报错**。判断成功要看内容是否可解析、数值是否有效，而不是只看状态码。

## 测试

离线单测，用 Flask 进程内客户端，不打真实网络：

```powershell
uv run --offline --python .venv\Scripts\python.exe python -B -m unittest -v
```

## 容器部署

构建上下文是**仓库根目录**，因为镜像里要带上根目录的 `LICENSE` 与 `NOTICE`（Apache-2.0 要求分发时随附）：

```powershell
docker build -f apps/fund-collector/Dockerfile -t fundmanager-fund-collector .
docker run --rm -p 127.0.0.1:8000:8000 fundmanager-fund-collector
```

根目录的 `.dockerignore` 会排除 `node_modules`、`.venv`、`__pycache__` 和数据库文件，上下文不会把整个仓库塞进去。

Fastify 与采集器同在容器网络时，把 `FUND_NAV_COLLECTOR_URL` 配成容器内部主机名。**采集器不设鉴权**，只用于本机或可信内网，不要直接暴露公网。

## 注意

- 采集器由开发者手动启动，`AGENTS.md` 规定 agent 不得擅自拉起服务实例。
- 依赖版本在 `requirements.txt` 中固定（`akshare` 1.20.77、`Flask` 3.1.3、`requests` 2.34.2、`waitress` 3.0.2、`beautifulsoup4` 4.15.0、`lxml` 6.2.1）；AKShare 上游改动频繁，升级依赖后先跑一遍单测再信它。

### 申万二级持仓穿透

[天天基金资产配置](https://fundf10.eastmoney.com/zcpz_001577.html)提供股票、债券和现金占净值比例。AKShare 的 `fund_portfolio_hold_em` 按年读取股票，[申万行业变动表](https://www.swsresearch.com/swindex/pdf/SwClass2021/StockClassifyUse_stock.xls)单独直连，使用系统信任的证书和 AKShare 的 User-Agent，不修改其他请求的代理设置。解析成功后按北京日期在进程内缓存，失败时交由后端重试。匹配报告日或之前最后一次生效的股票分类。二级代码表 `sw-level2.csv` 取自 [申万 2021 行业代码表](https://tushare.pro/document/2?doc_id=181)，按代码前四位匹配。未匹配证券不推测行业。

按资产配置表报告期查询对应年份，近期图表补充同日缺项，存托凭证单列。持仓按年采集，单年请求失败保留其他年份。申万源超时保留股票明细。仅在半年报或年报未触及 100 行上限且权重合计与股票仓位相符时认定完整，境外基金不认定完整。
