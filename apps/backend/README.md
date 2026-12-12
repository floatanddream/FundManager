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
| `FUND_LEDGER_DB_PATH` | 记账必填 | SQLite 文件路径，例如 `E:\Github\FundManager\fundmanager.sqlite`；测试用 `:memory:`。不设置时账本相关接口不可用（`ledgerStore` 为 `null`） |
| `FUND_LEDGER_USER_ID` | 记账必填 | 令牌绑定的账本归属，例如 `local-owner` |
| `FUND_LEDGER_TOKEN` | 记账必填 | 前端 Bearer 令牌；缺失时接口返回 503 `AUTH_NOT_CONFIGURED` |
| `FUND_NAV_COLLECTOR_URL` | 采集必填 | 采集器地址，例如 `http://127.0.0.1:8000`。不设置时只用手工录入的净值，自动同步不启动 |

最小可跑配置（Windows PowerShell）：

```powershell
$env:FUND_LEDGER_DB_PATH = 'E:\Github\FundManager\fundmanager.sqlite'
$env:FUND_LEDGER_USER_ID = 'local-owner'
$env:FUND_LEDGER_TOKEN = '<自己生成的随机串>'
$env:FUND_NAV_COLLECTOR_URL = 'http://127.0.0.1:8000'
pnpm --filter backend dev
```

## 接口

所有接口前缀 `/api`，除 `GET /` 外都需要 `Authorization: Bearer <FUND_LEDGER_TOKEN>`。

响应统一为 `{ code, errorCode, data, msg }`：`code` 与 HTTP 状态一致，成功时 `errorCode` 为 `null`，失败时保留稳定业务标识（如 `INVALID_TOKEN`、`FUND_NOT_FOUND`）。新建交易返回 201，幂等重试返回 200。

| 分组 | 接口 | 说明 |
| --- | --- | --- |
| 服务 | `GET /` | 连通性检查，无需令牌 |
| 交易 | `GET /api/trades`、`POST /api/trades` | 按基金、类型、状态筛选；录入申购、赎回、现金分红、红利再投 |
| 交易 | `PATCH /api/trades/:id` | 修正已录入交易，生成新版本 |
| 交易 | `POST /api/trades/:id/void`、`GET /api/trades/:id/revisions` | 作废交易（保留记录）与版本追溯 |
| 待确认 | `GET /api/trade-orders`、`POST /api/trade-orders` | 待确认申购、待到账赎回 |
| 待确认 | `POST /api/trade-orders/:id/confirm`、`/cancel`、`/settle` | 确认、撤销、到账 |
| 资产 | `GET /api/assets` | 全部持仓汇总：市值、份额、成本、累计盈亏 |
| 资产 | `GET /api/assets/:fundCode` | 单只基金持仓明细 |
| 资产 | `GET /api/assets/:fundCode/history` | 每日收益明细，可按区间查询 |
| 资产 | `GET /api/assets/:fundCode/trend` | 个人盈亏走势（今日 / 1w / 1m / 3m / 1y / all / custom，日周月年粒度） |
| 资产 | `GET /api/assets/:fundCode/intraday` | 指定日期的盘中估值曲线与预估日收益 |
| 资产 | `GET /api/assets/:fundCode/reconciliation` | 按基金对账：账本份额成本与逐笔流水核对 |
| 资产 | `GET /api/assets/industries` | 组合行业分布：折算金额、占比、覆盖率、未知部分 |
| 基金 | `GET /api/funds/:fundCode/name` | 基金名称（带本地缓存） |
| 基金 | `GET /api/funds/:fundCode/performance` | 公开净值走势与区间涨跌幅，采集器不可用时回退本地净值 |
| 基金 | `GET /api/funds/:fundCode/industries` | 单只基金最新报告期行业配置 |
| 基金 | `POST /api/funds/:fundCode/nav/sync` | 手动同步确认净值，返回 `updated` / `unchanged` / `no_data` |

行业分布两个接口随阶段 3 最后一项交付，字段定义见 `packages/contracts/src/industries.ts`。

手动同步示例：

```powershell
curl.exe -sS -X POST "http://localhost:3001/api/funds/001557/nav/sync" `
    -H "Authorization: Bearer $env:FUND_LEDGER_TOKEN" `
    -H "Content-Type: application/json" --data '{}'
```

## 自动同步

`plugins/confirmed-nav-sync.ts` 在服务启动后按分钟对齐检查时点（北京时间）：

| 任务 | 时点 | 行为 |
| --- | --- | --- |
| 盘中估值 | 交易日 09:30–11:30、13:00–15:00，每 5 分钟 | 对当前持有的基金逐个取上游估值并入库 |
| 确认净值 | 交易日 20:30、22:00、23:30；每天 09:00 补查最近交易日 | 上游未发布则等下一轮；失败后 1 分钟、3 分钟各重试一次 |
| 历史补齐 | 交易变更后、服务启动时 | 回填持仓基金缺失的净值日 |

交易日历不可用时只记 `warn` 日志并跳过本轮，不会按普通工作日猜测；采集器整体不可用不影响已有净值的展示。

## 代码结构

```
src/
├── app.ts                 Fastify 装配：统一错误处理 + autoload
├── response.ts            success / sendFailure 响应封装
├── plugins/               database（打开 SQLite 并跑迁移）、sensible、support、confirmed-nav-sync、fund-catalog、industry-sync
├── routes/                HTTP 层，只做参数校验与响应，不写算式
├── ledger/                store 接口与 sqlite 实现、份额与成本计算、对账、收益历史、精度处理
└── funds/                 采集器客户端、净值同步、净值回填、走势、盘中估值、行业同步、交易日历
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
- **采集失败不等于数据错**：走势接口会标出数据来源（`collector` / `local`）；采集器返回 502 时仍可用本地已有净值，但平台日增长率缺失时区间涨跌幅返回 `null`，不编造。
- **不要绕过存储层改库**：所有写入走 `ledger/store.ts` 接口，直接改 SQLite 会让份额、成本与交易版本对不上。
