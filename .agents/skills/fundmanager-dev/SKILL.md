---
name: fundmanager-dev
description: 在 FundManager 仓库规划、开发、排查和验收基金记账、行情采集、持仓分析与预警功能。适用于按阶段推进任务、修改 Web 或 Fastify 接口、调整采集与存储，以及项目交接和结项。
---

# FundManager 开发指南

路径均相对仓库根目录。先读 `AGENTS.md`，按任务查阅对应文档和实现。项目规范以仓库最新版本为准。

## 接手任务

- 用户说“继续”或给出步骤编号时，从 `docs/unfinished/README.md` 找到对应阶段文件，核对该节的任务、计算口径和验收记录。结合 `git status --short` 和近期提交区分已提交、开发中和待验收的工作。
- 需求背景查 `docs/initFeat.md`，环境和测试查 `docs/monorepo.md`。文档与实现有差异时说明实际情况。遇到影响收益、日期、权限或数据写入的歧义，先向用户确认。
- 新增或变更功能时，先说明做法、影响范围、风险和验收方法，取得同意后再改代码。用户只问方案时停在方案。已批准的任务按原范围继续。修复问题先核对症状和实现。
- 用户允许并行时，先确定共享契约和计算口径，再按模块划分修改范围。只委派边界明确的工作，由主 Agent 统一验收。

## 按改动定位代码

只改受影响的层。跨端开发可以基金持仓披露为例，沿以下路径查找同类实现。

### 接口与业务

- 在 `packages/contracts/src/fund-disclosure.ts` 查看共享类型，在包入口导出。两端用 `import type` 引用 `@fundmanager/contracts`，表单草稿和存储模型留在各自应用。
- 参考 `apps/backend/src/routes/fund-portfolio.ts`，同步检查 Fastify 请求与响应 Schema，避免字段在序列化时丢失。沿用认证逻辑与 `apps/backend/src/response.ts`，数字 code 与 HTTP 状态一致，msg 说明具体操作和结果。
- 公共基金数据在 `apps/backend/src/funds/` 处理，个人交易、份额、成本和盈亏在 `apps/backend/src/ledger/` 计算。前端复用计算结果。
- SQL 迁移放在 `databases/`，检查 `apps/backend/src/plugins/database.ts` 的注册和升级判断。通过存储接口读写。公共缓存与个人账本隔离，明确刷新和失效时机。
- 采集先查 `apps/fund-collector/README.md`。Python 通过 HTTP 提供上游数据，Fastify 校验、调度和入库。区分未披露、真实的零和采集失败，失败时保留已有有效数据。

### 页面与状态

在 `apps/web/src/` 下从 `api/fund-disclosure.ts` 跟到 `queries/fund-disclosure.ts` 和 `pages/funds/detail/FundDisclosure.tsx`。
路由归 `app/`，服务端数据用 TanStack Query，跨页客户端状态用 Zustand，局部交互留在组件。

复用 `components/ui/` 的 shadcn/ui 组件，缺少时按项目配置引入。业务组件不直接引用 Base UI 或用原生控件替代。图表沿用 ECharts。

写 TypeScript 时按 `AGENTS.md` 检查格式和中文注释。导出函数写 JSDoc，后端接口使用具名处理函数，在声明上方写明用途、参数、返回值和必要的认证或写入行为。

## 验收与交接

- 用最少步骤验证真实用户能触发的场景。后端优先用 Fastify `inject()` 和独立内存库，迁移要核对旧数据保留。不得直接操作用户数据库，删除文件前先征得同意。
- 按改动选用根目录的 `pnpm test`、`pnpm build`、`pnpm lint`（仅 Web）。Python 使用独立虚拟环境，例如在 `apps/fund-collector/` 下运行 `.venv\Scripts\python.exe -m unittest test_portfolio_industries`。
- 服务只能由用户启动或重启。联调时访问已运行的 Web（3002）、Fastify（3001）和采集器（8000）。不输出令牌，不向真实账本写入测试交易。服务不可用时先完成独立验证，说明余项。
- 排查同步问题时，用相同基金代码和日期依次核对采集结果、后端接口和页面。区分确认净值、盘中估值和场内成交价。比较披露数据时核对报告期、完整或部分披露、占比分母。
- 把任务和结果写入对应阶段文件，区分样本测试、真实 API 和用户浏览器验收。用户确认结项后更新总览，保留未验证项。保持 `AGENTS.md` 精简。
- 用户要求提交时，按功能、修复和文档等独立变更分组，使用 `类型: 简短中文摘要`，例如 `fix: 保留未披露的资产比例`。核对提交范围和剩余改动。
