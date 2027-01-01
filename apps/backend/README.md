# backend

> FundManager 的 HTTP 服务：接收交易流水，维护账本与持仓，计算每日盈亏，并与采集器协作补齐确认净值、盘中估值和行业配置。

Fastify 5 + TypeScript + Node.js 内置 `node:sqlite`。所有业务数据都在一个本地 SQLite 文件中，没有外部数据库依赖。

## 启动

在仓库根目录（推荐，会同时起前端）：

```powershell
pnpm dev
```

只启动后端：

```powershell
pnpm --filter backend dev      # 编译 + 监听重编译 + fastify-cli 热重启，端口 3001
pnpm --filter backend start    # 编译后以生产模式启动，端口 3001
```

`dev` 与 `start` 都会读取 `apps/backend/.env`（文件不存在时忽略）。也可以直接在终端里设置环境变量。

## 环境变量

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `FUND_LEDGER_DB_PATH` | 记账必填 | SQLite 文件路径，例如 `E:\Github\FundManager\fundmanager.sqlite`；测试用 `:memory:`。不设置时 `authStore`、`ledgerStore`、`catalogStore`、`fundProfiles`、`fundHistory` 均为 `null`，账本、目录与详情接口都不可用 |
| `FUND_LEDGER_USER_ID` | 记账必填 | 令牌绑定的账本归属，例如 `local-owner` |
| `FUND_LEDGER_TOKEN` | `legacy` 记账必填 | 前端 Bearer 令牌；缺失时接口返回 503 `AUTH_NOT_CONFIGURED`。`account` 模式下不读取该变量 |
| `FUND_NAV_COLLECTOR_URL` | 采集必填 | 采集器地址，例如 `http://127.0.0.1:8000`。不设置时只用手工录入的净值，自动同步不启动 |
| `FUND_AUTH_MODE` | 可选 | `legacy`（默认）或 `account`，填其他值启动即抛错 |
| `FUND_AUTH_ALLOW_REGISTRATION` | 可选 | 仅 `account` 模式生效，值为 `true` 时开放注册，默认关闭 |
| `FUND_WEB_ORIGIN` | `account` 生产必填 | 允许发起写操作的前端来源。开发默认 `http://localhost:3002`，`NODE_ENV=production` 时必须显式配置且为 HTTPS |
| `NODE_ENV` | 可选 | 为 `production` 时启用 Secure Cookie 与来源强校验 |

两种认证模式的差异见[认证模式](../../docs/monorepo.md#认证模式)。

最小可跑配置（Windows PowerShell）：

```powershell
$env:FUND_LEDGER_DB_PATH = 'E:\Github\FundManager\fundmanager.sqlite'
$env:FUND_LEDGER_USER_ID = 'local-owner'
$env:FUND_LEDGER_TOKEN = '<自己生成的随机串>'
$env:FUND_NAV_COLLECTOR_URL = 'http://127.0.0.1:8000'
pnpm --filter backend dev
```

## 接口

除 `GET /` 与 `GET /example` 外，接口都在 `/api` 下且需要认证。认证方式由 `FUND_AUTH_MODE` 决定：`legacy` 模式带 `Authorization: Bearer <FUND_LEDGER_TOKEN>`，`account` 模式靠 `fund_session` Cookie 会话。

响应统一为 `{ code, errorCode, data, msg }`：`code` 与 HTTP 状态一致，成功时 `errorCode` 为 `null`，失败时保留稳定业务标识（如 `INVALID_TOKEN`、`FUND_NOT_FOUND`）。新建交易返回 201，幂等重试返回 200。

| 分组 | 接口 | 说明 |
| --- | --- | --- |
| 服务 | `GET /`、`GET /example` | 连通性检查与响应格式示例，无需认证 |
| 账号 | `GET /api/auth/config` | 公开认证配置：模式与是否开放注册，无需认证 |
| 账号 | `POST /api/auth/register`、`POST /api/auth/login` | 注册与登录，登录成功下发 HttpOnly Cookie |
| 账号 | `GET /api/auth/me`、`PATCH /api/auth/profile`、`PATCH /api/auth/password` | 当前身份、改昵称、改密码（改密会撤销其他设备的会话） |
| 账号 | `GET /api/auth/sessions`、`DELETE /api/auth/sessions/:id` | 登录设备列表与撤销指定设备 |
| 账号 | `POST /api/auth/logout`、`POST /api/auth/logout-all` | 退出当前设备与退出全部设备 |
| 交易 | `GET /api/trades`、`POST /api/trades` | 按基金、类型、状态筛选；录入申购、赎回、现金分红、红利再投 |
| 交易 | `PATCH /api/trades/:id` | 修正已录入交易，生成新版本 |
| 交易 | `POST /api/trades/:id/void`、`GET /api/trades/:id/revisions` | 作废交易（保留记录）与版本追溯 |
| 交易 | `GET /api/funds/:fundCode/trade-markers` | 指定基金的买卖标记，供走势图打点 |
| 待确认 | `GET /api/trade-orders`、`POST /api/trade-orders` | 待确认申购、待到账赎回 |
| 待确认 | `POST /api/trade-orders/:id/confirm`、`/cancel`、`/settle` | 确认、撤销、到账 |
| 资产 | `GET /api/assets` | 全部持仓汇总：市值、份额、成本、累计盈亏 |
| 资产 | `GET /api/assets/:fundCode` | 单只基金持仓明细 |
| 资产 | `GET /api/assets/:fundCode/history` | 每日收益明细，可按区间查询 |
| 资产 | `GET /api/assets/:fundCode/trend` | 个人盈亏走势（今日 / 1w / 1m / 3m / 1y / all / custom，日周月年粒度） |
| 资产 | `GET /api/assets/:fundCode/intraday` | 指定日期的盘中估值曲线与预估日收益 |
| 资产 | `GET /api/assets/:fundCode/reconciliation` | 按基金对账：账本份额成本与逐笔流水核对 |
| 资产 | `GET /api/assets/analysis` | 当前持仓的区间收益、回撤与基金贡献拆解 |
| 资产 | `GET /api/assets/overlap` | 持仓基金之间的重叠持股 |
| 行业 | `GET /api/assets/allocation`、`GET /api/assets/industries` | 资产类别占比；组合行业分布（折算金额、占比、覆盖率、未知部分） |
| 行业 | `GET /api/funds/:fundCode/industries` | 单只基金最新报告期行业配置 |
| 基金 | `GET /api/funds`、`GET /api/funds/filters` | 全市场基金目录的搜索、筛选、排序与分页；返回可用筛选项 |
| 基金 | `GET /api/funds/:fundCode`、`GET /api/funds/:fundCode/name` | 基金详情与基金名称（带本地缓存） |
| 基金 | `GET /api/funds/:fundCode/performance`、`/nav-history`、`/returns` | 公开净值走势与区间涨跌幅、历史净值、分阶段收益 |
| 基金 | `GET /api/funds/:fundCode/portfolio`、`/portfolio/summary` | 披露持仓明细与汇总 |
| 基金 | `GET /api/funds/:fundCode/comparison`、`/drawdown` | 与基准的对比、回撤 |
| 基金 | `POST /api/funds/:fundCode/dca/simulate` | 定投模拟 |
| 基金 | `GET /api/funds/:fundCode/klines`、`/events` | 场内 ETF 日线、分红与折算事件 |
| 基金 | `POST /api/funds/:fundCode/nav/sync` | 手动同步确认净值，返回 `updated` / `unchanged` / `no_data` |
| 指数 | `GET /api/indices` | 指数行情 |
| 预警 | `GET`/`POST`/`PATCH`/`DELETE /api/alerts/rules` | 预警规则的增删改查 |
| 预警 | `GET /api/alerts/funds/:fundCode`、`POST .../refresh` | 单只基金的监测范围与即时刷新 |
| 预警 | `GET /api/alerts/history`、`GET /api/alerts/unread-count` | 通知历史与未读数 |
| 预警 | `PATCH /api/alerts/history/read-all`、`PATCH /api/alerts/history/:id/read` | 全部已读与单条已读 |
| 预警 | `GET /api/alerts/stream` | SSE 事件流，按设备隔离，退出或换号即关闭 |

字段定义统一见 `packages/contracts/src/`，例如行业分布的 `IndustryReport`、`AllocationResponse` 在 `industries.ts`。

手动同步示例：

```powershell
curl.exe -sS -X POST "http://localhost:3001/api/funds/001557/nav/sync" `
    -H "Authorization: Bearer $env:FUND_LEDGER_TOKEN" `
    -H "Content-Type: application/json" --data '{}'
```

## 自动同步

`plugins/confirmed-nav-sync.ts` 在服务启动后按分钟对齐检查时点（北京时间），负责与持仓相关的净值和估值：

| 任务 | 时点 | 行为 |
| --- | --- | --- |
| 盘中估值 | 交易日 09:30–11:30、13:00–15:00，每 5 分钟 | 对当前持有的基金逐个取上游估值并入库；失败后按 1、3、5 分钟递进退避 |
| 确认净值 | 交易日 20:30、22:00、23:30；每天 09:00 补查最近交易日 | 上游未发布则等下一轮；失败后 1 分钟、3 分钟各重试一次 |
| 历史补齐 | 交易变更后、服务启动时 | 回填持仓基金缺失的净值日 |

`plugins/market-sync.ts` 同步与持仓无关的公共目录数据：

| 任务 | 时点 | 行为 |
| --- | --- | --- |
| 基金目录、行情与标签 | 首轮在服务启动后；交易日 20:35、22:05、23:35 | 失败按 5、15、30、60 分钟退避重试 |

`plugins/industry-sync.ts` 同步行业配置与持仓披露，触发自服务启动、写入或确认交易，以及按北京日期每日一次的检查。

交易日历不可用时只记 `warn` 日志并跳过本轮，不会按普通工作日猜测；采集器整体不可用不影响已有净值的展示。

## 代码结构

```
src/
├── app.ts                 Fastify 装配：统一错误处理 + autoload
├── response.ts            success / sendFailure 响应封装
├── plugins/               database（打开 SQLite 并跑迁移）、auth（认证模式与 Cookie）、sensible、support、confirmed-nav-sync、market-sync、fund-catalog、industry-sync
├── routes/                HTTP 层，只做参数校验与响应，不写算式
├── ledger/                store 接口与 sqlite 实现、份额与成本计算、对账、收益历史、精度处理
├── funds/                 采集器客户端、净值同步、净值回填、走势、盘中估值、行业同步、交易日历
├── alerts/                预警规则求值、触发频率、通知、SSE 连接与盘中行情处理
├── auth/                  账号与密码、会话签发与撤销、Cookie 与来源校验、JSON Schema
└── tools/                 本机维护工具，如 bind-ledger（把旧令牌账本绑定到账号）
```

`app.ts` 用 `@fastify/autoload` 加载 `plugins/` 与 `routes/`，新增文件即生效，不需要注册表。计算逻辑集中在 `ledger/`，路由层不重复实现。

## 数据库

`databases/*.sql` 按序号在启动时执行，全部幂等：

| 文件 | 内容 |
| --- | --- |
| `001_initial.sql` | `ledger_accounts`、`trades`、`fund_navs` |
| `002_intraday_estimates.sql` | `fund_intraday_estimates` 盘中估值点 |
| `003_trade_dividends.sql` | 交易表补分红字段（列已存在时跳过） |
| `004_trade_orders.sql` | `trade_orders` 待确认交易 |
| `005_trade_revisions.sql` | `trade_revisions` 交易版本与作废追溯（列已存在时跳过） |
| `006_fund_industry_allocations.sql` | `fund_industry_allocations` 行业披露 |
| `007_portfolio.sql` | `fund_asset_allocations`、`stock_industries`、`fund_stock_holdings` 资产配置与披露持股 |
| `008_fund_catalog.sql` | `funds`、`fund_latest_quotes` 基金目录与最新行情 |
| `009_fund_profiles.sql` | `fund_profiles` 基金档案 |
| `010_fund_history.sql` | `fund_etfs`、`fund_public_events`、`fund_etf_sources`、`fund_etf_daily` ETF 名单、分红事件与日线 |
| `011_indices.sql` | `market_indices` 指数行情 |
| `012_portfolio_history.sql` | `fund_asset_history` 及持仓表补报告期字段 |
| `013_nullable_portfolio_weights.sql` | 重建 `fund_asset_allocations`，权重改为可空 |
| `014_alert_rules.sql` | `alert_rules` 预警规则 |
| `015_alert_notifications.sql` | `alert_rule_states`、`alert_notifications` 规则状态与通知历史 |
| `016_auth_accounts.sql` | `users`、`sessions` 账号与设备会话 |
| `017_nullable_last_login.sql` | 重建 `users`，最后登录时间改为可空 |

迁移文件从 `process.cwd()/databases` 或编译后的相对路径查找，因此**从仓库根目录启动**最稳；找不到文件会直接抛错，不会静默跳过。

## 测试

```powershell
pnpm --filter backend test   # 编译 + 测试类型检查 + Vitest
pnpm test                    # 仓库根目录，同时跑 Web 逻辑测试
```

测试通过 `fastify.inject()` 在进程内发请求，账本用独立的内存 SQLite，采集器用 `vi.stubGlobal('fetch', ...)` 模拟。不需要启动真实服务，也不打真实网络。

`test/tsconfig.json` 会对测试代码单独做类型检查，这一步已经包含在 `pnpm test` 里。

## 注意事项

- **`node:sqlite` 是实验特性**：Node 24 上直接可用；Node 22 会打印 ExperimentalWarning 但功能正常。本机数据文件不要提交（`.gitignore` 已屏蔽 `*.sqlite`）。
- **采集失败不等于数据错**：净值来源标为 `confirmed`（确认净值）或 `trade`（成交净值），走势中的盘中点标为 `estimated`；采集器返回 502 时仍可用本地已有净值，但平台日增长率缺失时区间涨跌幅返回 `null`，不编造。
- **不要绕过存储层改库**：所有写入走 `ledger/store.ts` 接口，直接改 SQLite 会让份额、成本与交易版本对不上。
