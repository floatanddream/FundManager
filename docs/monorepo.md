# Monorepo 初始化

## 目录与技术栈

| 路径 | 用途 |
| --- | --- |
| `apps/web` | Vite 官方 `react-ts` 模板，包含 React、TypeScript、Tailwind CSS 和 shadcn/ui。UI 组件位于 `src/components/ui/`。 |
| `apps/backend` | Fastify 后端、账本接口、持仓计算和进程内测试。 |
| `apps/fund-collector` | Python HTTP 采集服务，提供确认净值、历史净值、盘中估值、基金目录与行情、指数与 ETF 名单、分红事件、披露持仓与申万行业分类、交易日历。 |
| `packages/contracts` | Web 与 Fastify 共用的 HTTP 请求和响应类型。 |
| `databases/` | SQLite 建表及迁移 SQL。 |
| `pnpm-workspace.yaml` | 注册 `apps/*` 与 `packages/*` 工作区。依赖版本统一记录在根目录 `pnpm-lock.yaml`。 |
| `docs/` | 功能需求、原型和开发记录。 |

初始化使用 Node.js 24 和 pnpm 12.28.0，当前验证环境为 Node.js 25.9.0。仓库没有钉版 Node，换版本前先跑一遍 `pnpm test`。直接依赖按 npm 官方仓库的稳定版 `latest` 安装。Vite 8.4.2 在初始化时发布未满一天，工作区对这一确切版本设置了发布时间例外，其他依赖使用 pnpm 默认策略。

## Web 前端目录

`apps/web/src/` 下，`app/` 管理应用布局和 hash 路由，`pages/` 存放页面，`components/` 存放共用交易表单和 shadcn/ui 组件。

`api/` 通过原生 fetch 调用后端。`queries/` 使用 TanStack Query 管理请求缓存，交易保存后刷新当前账本的资产、交易和持仓详情。`stores/` 使用 Zustand 保存当前账本会话，访问令牌保存在页面内存，断开连接时清理查询缓存。

交易账本表单切页后保留草稿。资产详情弹窗带入当前基金。提交失败后原样重试沿用同一个请求编号。 用户于 2026-12-12 确认重构后的浏览器交易录入验收通过。

## 共享 API 契约

Web 和 Fastify 通过 pnpm 的 `workspace:*` 引用私有包 `@fundmanager/contracts`，使用 `import type` 共享 API 响应结构、交易录入和查询、资产汇总与详情，以及基金名称查询的类型。

修改接口字段时，先更新共享类型，再检查 Fastify 的 JSON Schema、响应转换和 Web 调用方。共享包随前后端进行类型检查，无需单独构建。

## 本地命令

在项目根目录运行以下命令安装、构建并验证工作区。`pnpm lint` 只检查 Web 的 oxlint，后端没有独立 lint，靠 `pnpm build` 的 `tsc` 与 `pnpm test` 的类型检查兜底。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm lint
pnpm test
```

前后端 TypeScript 测试统一使用 Vitest。后端通过 Fastify 的 `inject()` 在进程内执行 HTTP 请求，以独立的 SQLite 内存库覆盖交易录入、持仓汇总及资产详情。Web 测试覆盖可以独立执行的界面业务逻辑。

在仓库根目录的同一个 PowerShell 中，先完成下方的本地账本配置，再运行一条命令，并行启动 Vite 前端和 Fastify 后端。

```sh
pnpm dev
```

打开 [前端页面](http://localhost:3002)。默认的 `legacy` 模式下输入配置的访问令牌即可连接账本，`account` 模式下改用登录页或注册页。Vite 将 `/api` 请求代理到 `http://localhost:3001`。两个服务的日志显示在同一终端，按 Ctrl+C 停止。

## 本地账本配置

### Web 与后端的响应约定

Fastify 响应体中的 `code` 为数字，与实际 HTTP 状态码一致。成功时 `errorCode` 为 `null`，`data` 保留原始 JSON 类型，`msg` 说明操作结果。例如空交易列表返回 `{"code":200,"errorCode":null,"data":[],"msg":"账本暂无交易记录"}`。新交易返回 201，幂等重试返回 200。

失败时 `code` 为 4xx 或 5xx，`errorCode` 保留原业务错误标识，`data` 为 `null`，`msg` 提供错误说明。例如令牌无效返回 401 和 `INVALID_TOKEN`，身份配置缺失返回 503 和 `AUTH_NOT_CONFIGURED`，数据库未配置返回 503 和 `LEDGER_NOT_CONFIGURED`。旧客户端需要将 `code === "0"` 改为判断 HTTP 2xx，并从 `errorCode` 读取业务错误。

`account` 模式另有 `AUTH_REQUIRED`、`SESSION_EXPIRED`、`SESSION_REVOKED`（均为 401），`ACCOUNT_DISABLED` 与 `ORIGIN_FORBIDDEN`（均为 403），以及账本已绑定账号后仍用旧令牌的 `AUTH_MODE_DISABLED`（403）。

### 认证模式

后端用 `FUND_AUTH_MODE` 选择认证方式，只接受 `legacy` 与 `account` 两个值，默认 `legacy`。填其他值会在启动时抛错，不会悄悄回退到旧模式。

| 模式 | 凭证 | 适用场景 |
| --- | --- | --- |
| `legacy`（默认） | 固定令牌，放在 `Authorization: Bearer` | 本机单人使用，配置最省事 |
| `account` | 用户名密码登录，HttpOnly Cookie 会话 `fund_session` | 需要区分使用者、多设备登录与撤销设备 |

`legacy` 模式下一个令牌绑定一个账本，没有多用户与权限体系。`account` 模式下每个账号一本账，数据按账号隔离，会话有效期 7 天，登录时勾选「记住我」为 30 天。

账本一旦绑定到账号，旧的 Bearer 令牌会被拒绝并返回 403 `AUTH_MODE_DISABLED`。已有账本要继续使用，先在仓库根目录执行 `pnpm --filter backend bind:ledger` 把它绑定到账号。

`account` 模式还涉及三个变量：

| 变量 | 说明 |
| --- | --- |
| `FUND_AUTH_ALLOW_REGISTRATION` | 值为 `true` 时开放注册，默认关闭 |
| `FUND_WEB_ORIGIN` | 允许发起写操作的前端来源。开发默认 `http://localhost:3002`；`NODE_ENV=production` 时必须显式配置且为 HTTPS，否则启动抛错 |
| `NODE_ENV` | 为 `production` 时启用 Secure Cookie 与来源强校验 |

### 连接个人账本

首批使用 Node.js 24 内置的 SQLite 驱动。下面是 `legacy` 模式的配置：由后端把一个访问令牌绑定到一个用户，Web 请求携带 Bearer 令牌，后端从服务端配置确定账本归属。Web 与后端通过 `/api` 通信。

在启动后端的 PowerShell 中设置以下环境变量。示例将数据库文件放在仓库根目录，路径使用绝对路径，便于从工作区的不同目录启动。

```powershell
$env:FUND_LEDGER_DB_PATH = Join-Path (Get-Location).Path 'fundmanager.sqlite'
$env:FUND_LEDGER_USER_ID = 'local-owner'
$tokenBytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($tokenBytes)
$rng.Dispose()
$env:FUND_LEDGER_TOKEN = [Convert]::ToBase64String($tokenBytes)
```

首次连接 Web 时使用该令牌。若要跨终端重启后继续使用同一个账本，请保留数据库文件并沿用同一个用户 ID。令牌可单独轮换。测试使用独立的内存数据库。

### 手动同步确认净值

按[采集器开发说明](../apps/fund-collector/README.md)启动采集服务，再为 Fastify 配置 `FUND_NAV_COLLECTOR_URL=http://127.0.0.1:8000`。可以先在启动 Fastify 的 PowerShell 中设置 `$env:FUND_NAV_COLLECTOR_URL`，也可以写入 `apps/backend/.env` 后重启后端。

使用当前账本的访问令牌调用 Fastify 的手动同步接口。

```powershell
$ledgerToken = Read-Host "账本访问令牌"
curl.exe -sS -X POST "http://localhost:3001/api/funds/001557/nav/sync" `
    -H "Authorization: Bearer $ledgerToken" `
    -H "Content-Type: application/json" `
    --data '{}'
```

返回 `updated` 表示写入了净值，`unchanged` 表示同一日期的净值一致，`no_data` 表示采集器暂未提供确认净值。`msg` 会说明具体基金、可用的净值日期和同步结果。采集器不可用时返回 HTTP 502，已有净值照常用于估值。同步成功后，在资产详情点击「刷新」即可核对净值日期、市值和盈亏。

### 自动采集基金数据

Fastify 在 `FUND_NAV_COLLECTOR_URL` 和账本配置就绪后自动读取当前持有的六位基金代码。手动同步接口可继续使用。以下时间均为北京时间。

| 数据 | 自动采集时间 |
| --- | --- |
| 盘中估值 | 交易日 09:30–11:30 和 13:00–15:00，每 5 分钟采集一次。 |
| 确认净值 | 交易日 20:30、22:00、23:30 查询当日净值，每天 09:00 补查最近一个交易日。Fastify 启动后也会补查。 |
| 基金行情与标签 | 交易日 20:35、22:05、23:35；首轮在 Fastify 启动后，失败按 5、15、30、60 分钟退避重试。 |
| 行业配置与持仓披露 | 服务启动、录入或确认交易后，以及每日首次检查。 |

上游尚未发布目标日期净值时，保留最近确认净值并等下一轮检查。网络或采集服务暂时失败时，确认净值与历史回填等待 1 分钟、再 3 分钟各补查一次，盘中估值按 1、3、5 分钟递进退避。已达到目标日期的基金跳过自动同步。

盘中估值用上游提供的时间单独保存，缺值时保留当天已取得的最近估值。资产详情打开时每 5 分钟刷新一次，当日确认净值入库后结束该日估值展示。不同基金的盘中覆盖可能不同。交易日历缺少对应年度安排时，相关日期的自动任务会等待日历补齐，手动确认净值同步仍可使用。

### 后续 PostgreSQL 迁移

SQLite 用于当前本机开发，后续计划采用 PostgreSQL 和 `pg`。迁移时需提供 PostgreSQL 专用建表 SQL，迁入账本、交易和净值并保留记录 ID 与交易顺序，再用相同样例核对迁移前后的份额、成本和盈亏。并发赎回和重复提交需在 PostgreSQL 上复测。Web 沿用相同的业务接口。
