# VibeLens / TestLens AI — VibeCoding 全生命周期研发与测试可视化中枢

面向 **AI 驱动研发（VibeCoding / Claude Code / Cursor / Codex / Antigravity）** 的**本地优先（Local-First）全生命周期追踪与测试可视化平台**。

核心设计原则：**清晰、可视化、人类阅读友好、AI 通过 CLI 原生协同**。打通「需求定界 → 架构设计 → 任务拆解 → AI 编码 → 测试验证与修复 → 人类验收发布」完整闭环。

---

## 核心能力

### 1. VibeCoding 6 阶段全生命周期指挥台
- **6 阶段可视化进度管道**：`01 需求定界（PRD/Spec） → 02 架构设计（Design/ADR） → 03 任务拆解（Plan） → 04 AI 编码（Vibe Coding） → 05 测试验证（Verify） → 06 验收发布（Release）`。
- **人机协同引导工作台**：每阶段明确区分「人类这一步看什么」与「AI 这一步做什么」，支持实时勾选检查清单（Checklist）、沉淀人话产出摘要，并一键复制对应阶段 AI 引导提示词。
- **人类关注与拍板中心（Human Action Center）**：集中聚合待拍板决策（ADR / 需求歧义 / PRD-代码冲突）、阻塞与待验收任务、高风险待复核用例与未裁决失败聚类。
- **任务看板（Kanban）与项目故事线（Storyline）**：5 泳道任务看板关联功能模块、验收标准（AC）与 Commit，自动记录全生命周期里程碑动态。
- **发布与人类验收中心**：一页式交付检查单、功能模块交付矩阵、Release Notes 与自动生成的 Markdown 验收报告导出。

### 2. 多版本测试管理、方法论基线与防幻觉护栏
- **按模块浏览与钻取**：一级功能模块卡片总览（聚合通过率、P0 数、方法论覆盖率与分层统计），点击进入全宽模块用例详单。
- **多版本迭代三层解耦模型**：稳定 `Feature / Case Key` + 不可变用例快照（`@v1 → @v2` Diff）+ 版本测试计划（`Added / Modified / Regression / Deprecated`）+ Partial Run 最新有效状态聚合。
- **ISTQB 测试设计方法论与反幻觉护栏**：内置 9 类标准方法论（场景法 / 等价类 / 边界值 / 判定表 / 状态转换 / 成对组合 / 错误推测 / 权限安全 / 回归）与 4 套系统预设模板，强制关联 `requirementRef`（需求/规则锚点）拦截 AI 脑补孤立用例。
- **AI 分级自动审核策略**：系统设置可配置稳健分级 / 极致效率 / 严格人工策略，内置静态“反测试剧场”质量体检。

### 3. 富媒体执行证据链与 AI Fix Packet 修复闭环
- 支持 Playwright（含失败截图自动上传）、Vitest、JUnit XML 与通用 JSON 上报。
- 自动错误指纹聚类、人工裁决护栏、高信噪比 AI Fix Packet 与跨轮次修复追踪。

### 4. 零外部依赖本地优先架构
- **技术栈**：React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui + Radix UI + TanStack Table + Apache ECharts + Fastify + Node.js 原生 `node:sqlite`（WAL 模式）+ SSE 实时同步。
- **单进程单端口**：`http://127.0.0.1:4310` 统一托管 REST API、SSE 与 Web UI，本地数据存放在 `~/.testlens/`。

---

## 快速启动

环境要求：**Node.js >= 22.5（推荐 Node 24+）**、**pnpm >= 10**。

```bash
pnpm install
pnpm build
pnpm start
```

启动后访问：`http://127.0.0.1:4310`

- 如需体验演示项目（`aurora-commerce`，含 `v1.0.0 → v1.1.0 → v1.2.0` 多版本数据），可在空白首页点击 **「加载演示数据」** 或运行 `pnpm seed`。

## 开发模式

```bash
pnpm dev
# 后端: http://127.0.0.1:4310
# 前端: http://127.0.0.1:5175
```

## 本地 AI 编程工具 CLI 接入

```bash
# 1. 全局链接 CLI（可选，也可直接运行 node packages/cli/dist/bin.js）
pnpm --filter @testlens/cli link --global

# 2. 在被测项目根目录初始化本地绑定
testlens init --project my-app --name "我的 VibeCoding 项目"

# 3. 一键开启免提示词全自动同步（Always-On 规则 + Cursor alwaysApply + Git Hook + Claude Code Hooks）
testlens auto enable

# 可选：启动后台报告监听守护（测试一跑完秒级自动上报）
testlens watch --version v1.0.0

# 4. 查看全生命周期状态与待拍板决策
testlens lifecycle status --version v1.0.0 --json
testlens decision list --version v1.0.0 --status pending --json

# 5. 同步任务看板与里程碑
testlens task upsert --file .testlens-tasks.json --version v1.0.0 --json
testlens note add --stage coding --title "完成核心模块联调" --json

# 6. 测试方法论覆盖体检、测试结果上报与质量门禁
testlens case coverage --version v1.0.0 --json
testlens ingest --framework playwright --report ./playwright-report.json --version v1.0.0 --json
testlens fix-packet --version v1.0.0 --format json
testlens gate check --version v1.0.0 --json
```

## 文档

- 产品需求文档：[docs/PRD.md](./docs/PRD.md)
- 技术架构与开发计划：[docs/DEVELOPMENT_PLAN.md](./docs/DEVELOPMENT_PLAN.md)
- 内置 Agent Skill：[SKILL.md](./.agents/skills/testlens/SKILL.md)
