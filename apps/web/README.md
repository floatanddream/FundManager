# web

> FundManager 的浏览器界面：连接本机账本，录入交易，查看持仓、逐日盈亏、基金走势和盘中估值。

React 19 + Vite + TypeScript。数据层用 TanStack Query 管请求与缓存，图表用 ECharts，组件基于 shadcn/ui（Base UI + Tailwind CSS 4）。会话按后端的认证模式走两条路：`legacy` 用 zustand 存在内存的令牌，`account` 用 HttpOnly Cookie 会话。

## 启动

前端需要后端提供 `/api`，两者一起启动最省事：

```powershell
pnpm dev            # 仓库根目录：同时起 Web（3002）与后端（3001）
```

只起前端：

```powershell
pnpm --filter web dev       # http://localhost:3002
pnpm --filter web build     # 类型检查 + 生产构建，产物在 apps/web/dist
pnpm --filter web preview   # 预览构建产物（仍需后端在 3001）
pnpm --filter web lint      # oxlint
```

Vite 在 `vite.config.ts` 里把 `/api` 代理到 `http://localhost:3001`，所以前端代码里只写相对路径 `/api/...`，不需要配置后端地址。

## 连接账本

启动时先请求 `GET /api/auth/config` 取公开配置，由 `app/AuthGate.tsx` 按 `mode` 决定入口。账号服务失败时不会回退到旧令牌模式。

**`legacy`（默认）**：一个令牌绑定一个账本。打开页面后先在「连接账本」里粘贴启动后端时设置的 `FUND_LEDGER_TOKEN`，令牌作为 `Authorization: Bearer` 头传给每个请求。

- 令牌只存在 zustand 内存中，**刷新页面就要重新粘贴**，不会写进 localStorage 或 Cookie。
- 连接成功后右上角有「刷新」和「断开」；断开只清前端缓存，不动后端数据。
- 令牌错误返回 401 `INVALID_TOKEN`，后端没配置身份返回 503 `AUTH_NOT_CONFIGURED`，页面会直接显示这两类提示。

**`account`**：从登录页或注册页进入，凭证是后端下发的 HttpOnly Cookie `fund_session`，刷新页面不掉线，有效期 7 天，勾选「记住我」为 30 天。个人中心在 `#/settings/account`、`#/settings/security`、`#/settings/devices`，提供改昵称、改密码与撤销设备。会话失效返回 401 `AUTH_REQUIRED`、`SESSION_EXPIRED` 或 `SESSION_REVOKED`，账号停用返回 403 `ACCOUNT_DISABLED`。

## 页面与路由

路由用 hash，由 `src/app/routes.ts` 订阅 `hashchange` 实现，前进后退可恢复页面：

| 路由 | 页面 | 内容 |
| --- | --- | --- |
| 无 hash / `#/assets` | 「我的资产」 | 持仓汇总、市值与盈亏、资产配置与行业分布 |
| `#/ledger` | 「交易账本」 | 流水列表、按基金/类型/状态筛选、录入与修正、待确认交易、对账 |
| `#/position/<基金代码>` | 「资产详情」 | 单只基金持仓、逐日收益明细，以及「个人盈亏 / 基金走势 / 盘中估值」三个视图 |
| `#/analysis` | 「持仓分析」 | 区间收益与回撤、基金贡献拆解、重叠持股、披露持仓 |
| `#/funds` | 「基金查询」 | 全市场基金目录的搜索、筛选、排序与分页 |
| `#/funds/<基金代码>` | 「基金详情」 | 档案、历史净值与阶段收益、走势与 K 线、行业配置、披露持仓、基准对比与定投模拟 |
| `#/alerts`、`#/alerts/<基金代码>` | 「预警」 | 预警规则增删改查、监测范围、通知历史与未读标记 |
| `#/login`、`#/register` | 「登录」「注册」 | 仅 `account` 模式；支持记住我、密码显隐与输入校验 |
| `#/settings/account`、`/security`、`/devices` | 「个人中心」 | 仅 `account` 模式；改昵称、改密码、撤销登录设备 |

`legacy` 模式下访问登录、注册与个人中心会被重定向回「我的资产」。

资产详情默认展示持有以来的每日确认数据；今日有多个估值点时绘制盘中曲线，确认净值入库后换成确认结果。切换区间只影响曲线取点，持有以来累计盈亏始终独立显示。

## 代码结构

```
src/
├── app/            路由（hash）、认证门控、整体布局与用户菜单
├── pages/          页面：assets、ledger、position、analysis、funds（含 detail/）、alerts、auth、settings
├── components/     跨页面业务组件：fund/、industry/、notifications/ 等 + ui/ 下的 shadcn 组件
├── api/            fetch 封装：统一响应解析、令牌或 Cookie 凭证、SSE 事件流
├── queries/        TanStack Query 的 queryOptions 与 mutation
├── stores/         会话（legacy 令牌与缓存标识，仅内存）
└── lib/            格式化（金额、涨跌颜色）与可独立测试的表单/筛选逻辑
```

约定：

- **页面不直接 `fetch`**，走 `api/`；请求状态与失效走 `queries/`。
- **金额与份额格式化统一走 `lib/format.ts`**，涨用红色、跌用绿色（人民币习惯）。
- `lib/` 下的纯函数（交易表单换算、账本筛选）有 Vitest 用例，可在没有浏览器的环境下验证。

## 测试

```powershell
pnpm test                             # 仓库根目录，包含 Web 测试
pnpm exec vitest run apps/web         # 只跑前端测试
```

Vitest 装在根目录，`vitest.config.ts` 的 include 是 `apps/**/*.test.ts`，所以 `apps/web` 自己的 `package.json` 里没有 vitest 依赖，也不需要。

Web 有 9 个测试文件，覆盖 `lib/` 纯函数（表单换算、账本筛选、预警表单、登录校验）、`api/` 层（SSE 事件流、账号请求）以及 `queries/client.ts` 的 401 与会话切换处理，不引入 DOM 渲染测试。界面行为靠人工在页面上验收，验收结论记录在 `docs/unfinished/` 各阶段文档。

## 构建体积

生产构建时 `ProfitTrendChart` 经动态 `import()` 单独成 chunk，Vite 会提示部分产物超过 500 KB。目前按需使用 `echarts/core` + 具体图表与组件注册，若体积继续增长，优先考虑把图表路由再拆一层动态 `import()`。

## 注意

- 默认的 `legacy` 模式没有多用户与权限体系，把 3002/3001 暴露到公网等于把账本裸奔；`account` 模式虽能区分使用者，也**不要暴露到公网**。
- 界面文案全部中文，代码标识符与类型名保持英文。
- 新增 UI 组件优先用 `components.json` 配置的 shadcn 源生成，不要另引一套组件库。
