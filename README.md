# FundManager

> 本机自部署的场外公募基金记账与净值跟踪工具。录入交易流水，自动补齐确认净值和盘中估值，算清份额、成本与每日盈亏——数据只留在你自己的 SQLite 文件里。

它不接销售平台的交易接口，不预测涨跌，也不替你决策。它只回答三个问题：

- 我到底持有多少份、成本多少？
- 今天这笔盈亏是哪只基金、哪个净值日造成的？
- 这只基金的行业配置是什么样，我的组合又落在哪些行业上？

## 适合谁

- 在多个平台买场外公募基金，想用一个账本统一核对份额与成本；
- 想看每日净值、盘中估值和历史走势，又不愿把持仓交给第三方服务；
- 手上有 Node.js + Python 环境，愿意在本机起两个本地服务。

**不适合**：想要自动同步券商/平台账单、想要买卖建议、想在公网多用户共用的人。

## 快速开始

前置：Node.js 24（使用内置 `node:sqlite`）、pnpm 12、Python 3.12（采集器，可选但推荐）。

```powershell
# 1. 安装工作区依赖
pnpm install

# 2. 另开一个终端，启动采集器
cd apps/fund-collector
uv venv .venv --python 3.12
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
uv run --python .venv\Scripts\python.exe waitress-serve --listen=127.0.0.1:8000 app:app

# 3. 回到仓库根目录，配置账本（同一个终端内生效）
$env:FUND_LEDGER_DB_PATH = Join-Path (Get-Location).Path 'fundmanager.sqlite'
$env:FUND_LEDGER_USER_ID  = 'local-owner'
$env:FUND_NAV_COLLECTOR_URL = 'http://127.0.0.1:8000'
$tokenBytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($tokenBytes); $rng.Dispose()
$env:FUND_LEDGER_TOKEN = [Convert]::ToBase64String($tokenBytes)

# 4. 同时启动前端与后端
pnpm dev
```

打开 <http://localhost:3002>，把上一步生成的令牌粘贴进「连接账本」即可。Vite 会把 `/api` 代理到 <http://localhost:3001>。

令牌只保存在页面内存中，刷新页面需要重新粘贴；令牌轮换只需改 `FUND_LEDGER_TOKEN`，账本数据不受影响。后端也支持把上述变量写进 `apps/backend/.env`（`dev` / `start` 都会带上该文件）。

只用记账功能、不需要自动采集净值时，可以跳过第 2 步，不配置 `FUND_NAV_COLLECTOR_URL`。

以上是默认的 `legacy` 令牌模式。要改用账号登录，额外设置 `FUND_AUTH_MODE=account` 后重启后端，页面会换成登录与注册入口，详见[认证模式](docs/monorepo.md#认证模式)。

## 组成

| 目录 | 内容 | 技术栈 |
| --- | --- | --- |
| [`apps/backend`](apps/backend/README.md) | 账本、持仓、收益计算与数据同步的 HTTP 服务 | Fastify 5 · `node:sqlite` |
| [`apps/web`](apps/web/README.md) | 记账与查询界面 | React 19 · Vite · TanStack Query · ECharts |
| [`apps/fund-collector`](apps/fund-collector/README.md) | 基金目录与行情、净值与历史走势、披露持仓与行业配置、盘中估值、ETF K 线、指数与交易日历采集 | Python 3.12 · Flask · AKShare |
| [`packages/contracts`](packages/contracts/README.md) | 前后端共用的响应契约与业务类型 | TypeScript 类型（无构建） |
| `databases/` | SQLite 建表与迁移 SQL，按序号幂等执行 | — |
| `docs/` | 需求、开发说明、阶段任务与验收记录 | — |

数据来源是天天基金与东方财富的公开接口。采集器负责抓取和校验，Fastify 负责二次校验、入库与业务计算，Web 只读接口。

## 现在能做什么

| 阶段 | 状态 | 内容 |
| --- | --- | --- |
| [1. 本机记账](docs/unfinished/01-local-ledger.md) | 已完成 | 交易录入、现金分红与红利再投、持仓汇总 |
| [2. 基金数据接入](docs/unfinished/02-fund-data.md) | 已完成 | 采集器、确认净值同步、交易日历 |
| [3. 账本与资产页](docs/unfinished/03-ledger-and-assets.md) | 已完成 | 待确认交易、逐笔对账与交易修正、历史收益、个人盈亏走势、基金走势与盘中估值回看、行业分布；导入导出暂缓 |
| [4. 基金查询与详情](docs/unfinished/04-fund-details.md) | 4.1–4.5 已结项 | 搜索筛选、基金详情、持仓披露、基准对比、场内 ETF K 线；主源全历史入库与申万分类待复验 |
| [5. 持仓分析与预警](docs/unfinished/05-analysis-and-alerts.md) | 进行中 | 贡献拆解、重叠持股、跌幅与亏损阈值提醒、站内通知与多设备推送；5.4 目标配置暂缓，5.6.6.6 待交易时段复验 |
| [6. 发布与手机 App](docs/unfinished/06-release-and-mobile.md) | 进行中 | 账号认证、多设备会话、Web 登录与个人中心；6.1.5 待浏览器验收，6.2 起迁移 PostgreSQL 并部署 |

## 常用命令

在仓库根目录执行：

| 命令 | 用途 |
| --- | --- |
| `pnpm install` | 安装工作区依赖 |
| `pnpm dev` | 并行启动 Web（3002）与后端（3001） |
| `pnpm build` | 构建 Web 产物并编译后端 TypeScript |
| `pnpm test` | 编译后端 → 检查测试类型 → 跑 Vitest（含 Web 逻辑测试） |
| `pnpm lint` | 用 oxlint 检查 Web |
| `pnpm --filter backend start` | 单独以生产模式启动后端 |

采集器的启动、测试与容器部署见[采集器说明](apps/fund-collector/README.md)。

自动采集的时点（北京时间）：

| 数据 | 时点 |
| --- | --- |
| 盘中估值 | 交易日 09:30–11:30、13:00–15:00，每 5 分钟一次 |
| 确认净值 | 交易日 20:30、22:00、23:30；每天 09:00 补查最近交易日；服务启动时补查 |
| 基金行情与标签 | 交易日 20:35、22:05、23:35；首轮在服务启动时，失败按 5、15、30、60 分钟退避重试 |
| 行业配置与持仓披露 | 服务启动、录入或确认交易后，以及每日首次检查 |

## 目录结构

```
FundManager/
├── apps/
│   ├── backend/           Fastify 服务：路由 / 插件 / 账本 / 采集协作
│   ├── web/               React 前端：页面 / 组件 / 查询 / 会话
│   └── fund-collector/    Flask 采集器：AKShare 与公开接口
├── packages/
│   └── contracts/         共享响应契约与业务类型
├── databases/             SQLite 迁移 SQL（001–017）
└── docs/                  需求、开发说明、阶段任务与验收
```

## 文档入口

- [开发说明](docs/monorepo.md)：环境变量、连接账本、手动同步、自动采集时间表、PostgreSQL 迁移计划
- [系统功能文档](docs/initFeat.md)：完整需求与页面设计
- [阶段任务与验收](docs/unfinished/README.md)：逐阶段清单与实测结论
- [协作须知](AGENTS.md)：改动范围、编码哲学与测试取舍

## 边界与已知限制

- **认证分两种模式**：默认 `legacy` 用一个固定令牌对应一个账本，没有多用户与权限体系；设 `FUND_AUTH_MODE=account` 后启用账号、多设备会话与按用户隔离的账本，详见[认证模式](docs/monorepo.md#认证模式)。两种模式下都**不要把 3001 端口暴露到公网**。
- **不碰交易**：不调用任何下单接口，不保存平台凭证；买卖由你在平台操作后回记。
- **不预测涨跌**：只展示已发生的净值、估值与盈亏。
- **数据有延迟**：确认净值依赖上游发布时点，盘中估值是上游估算值，与平台显示不完全一致属正常。
- **交易日历有年度范围**：采集器只覆盖上交所已公告休市安排的年份，未录入年份会返回 503，自动任务会等待而不是按工作日瞎猜。
- **界面以中文、人民币、红色涨绿色跌为准**。

## 开发约定

动手前先读 [AGENTS.md](AGENTS.md)。几条硬规矩：不得擅自启动服务实例；不得用脚本直接改数据库；删除文件先问；修改代码前先给出计划并取得同意；测试只覆盖真实使用中会触发的路径。

## 许可

本项目自 2026-12-12 起采用 [Apache License 2.0](LICENSE)（SPDX：`Apache-2.0`）。根目录 `LICENSE` 为标准协议全文，`NOTICE` 记录版权所有与第三方组件说明。

**你可以**：商用、修改、私有部署、再分发，包括闭源分发修改后的版本。

**你需要**：保留版权声明与 `LICENSE` 文件；对修改过的文件作出说明；分发时一并提供 `NOTICE`；不得用本项目名称或作者名义为你的衍生版本背书。

相比 MIT，Apache-2.0 额外提供明确的专利授权（贡献者的专利随代码一并授权给你），并对商标使用划了边界。

### 协议不覆盖的部分

- **数据不是代码**。确认净值、盘中估值、披露持仓、交易日历均来自天天基金、东方财富与上交所公告等公开来源，运行时获取，**不在本协议授权范围内**。对外分发数据或搭建服务前，请自行核对这些来源的使用条款。
- **AKShare 是 MIT 许可的采集库**，但它的许可证只覆盖库本身，不覆盖它抓取的第三方数据。
- **不构成投资建议**。软件按「现状」提供，不附带任何担保；收益与盈亏计算仅供核对参考，因使用本软件产生的投资决策与损失由使用者自行承担。

