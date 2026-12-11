# TestLens AI —— 全栈技术架构与分阶段开发计划

> **视角**：全栈架构师 / 工程师  
> **目标**：从 0 到 1 落地本地优先（Local-First）部署的 **TestLens AI** 平台，包含 Web 可视化工作台、本地后端与 SQLite 引擎、多框架 CLI 工具链，以及面向本地 AI 编程工具的 `SKILL.md` 与对接提示词包。

---

## 1. 本地部署技术架构设计

### 1.1 系统总架构图

```mermaid
flowchart TB
    subgraph AI["本地 AI 编程工具 (Claude Code / Cursor / Codex / Antigravity)"]
        SKILL["SKILL.md + 对接提示词"]
        AGENT["Coding Agent 终端执行"]
        SKILL --> AGENT
    end

    subgraph REPO["被测本地业务项目"]
        CFG[".testlens.json 项目配置"]
        TESTS["Playwright / Vitest / Pytest 测试套件"]
        REPORTS["测试报告 + 截图/日志产物"]
        TESTS --> REPORTS
    end

    subgraph CLI["@testlens/cli (全局或 npx 调用)"]
        CMD["case / version / run / ingest / triage / fix-packet / gate / skill"]
        ADAPTER["报告解析适配器<br/>(Playwright / Vitest / JUnit / Generic)"]
        CMD --> ADAPTER
    end

    subgraph SERVER["本地单进程服务端 (@testlens/server :4310)"]
        API["Fastify REST API (/api/v1/*)"]
        SSE["SSE 实时事件流 (/api/v1/events)"]
        CLUSTER["失败指纹聚类 & Fix Packet 引擎"]
        STATIC["内置托管 Web UI 静态资源"]
        SQLITE[("SQLite (WAL 模式)<br/>~/.testlens/testlens.db")]
        FS[("本地证据目录<br/>~/.testlens/artifacts/")]
        API --> CLUSTER
        API --> SQLITE
        API --> FS
        API --> SSE
    end

    subgraph WEB["Web 可视化工作台 (@testlens/web)"]
        UI["React 19 + Tailwind CSS + shadcn/ui + Radix UI"]
        VIS["TanStack Table + ECharts + Diff Viewer"]
        UI --> VIS
    end

    AGENT -->|"CLI 调用 (--json)"| CMD
    REPORTS --> ADAPTER
    CFG -.-> CMD
    CMD -->|"HTTP JSON / Multipart"| API
    WEB <-->|"REST + SSE 实时刷新"| SERVER
```

### 1.2 核心技术栈选型与理由

| 层级 | 选型 | 核心理由 |
| :--- | :--- | :--- |
| **工程管理** | **pnpm Workspaces + TypeScript 5.x** | 共享 Zod 契约与类型（`shared`），前后端与 CLI 类型零漂移 |
| **前端 UI** | **React 19 + Vite + Tailwind CSS v4 + shadcn/ui + Radix UI** | 用户指定；高颜值现代 DevTool 质感，源码级可控，暗黑/亮色切换丝滑 |
| **前端数据与可视化** | **TanStack Query + TanStack Table + Apache ECharts + Lucide Icons** | 应对大用例表格筛选、多版本演进矩阵与质量趋势图表 |
| **后端服务** | **Fastify 5 + Zod Type Provider** | 启动极快（<100ms）、轻量低内存、支持 Multipart 证据上传、原生托管静态前端 |
| **本地数据库** | **SQLite (`better-sqlite3`, WAL 模式) + Drizzle ORM** | 真正零运维本地部署，单文件备份迁移，同步驱动吞吐极高，支持 SQL 窗口函数做多版本聚合 |
| **实时推送** | **Server-Sent Events (SSE)** | 相比 WebSocket 更轻量、自动断线重连，完美匹配“CLI 推测试进度 → 网页实时刷新” |
| **CLI 工具链** | **Commander.js + Picocolors + fast-xml-parser** | 支持 `--json` 机器输出、标准退出码、一键解析 Playwright/Vitest/JUnit 报告 |
| **可选容器化** | **Docker + docker-compose（单镜像）** | 本地首选 `npx/pnpm` 原生启动；同时提供可选 Docker 方案方便内网共享 |

---

## 2. Monorepo 工程目录结构

建议在工作区 `C:\Users\Administrator\orca\workspaces\ai\testlens`（确认后创建）下初始化：

```text
testlens/
├── package.json                 # pnpm monorepo 根脚本 (dev / build / start / test)
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── docs/
│   ├── PRD.md                   # 完整产品需求文档
│   └── DEVELOPMENT_PLAN.md      # 本技术架构与开发计划
├── packages/
│   ├── shared/                  # 前后端与 CLI 共享领域契约
│   │   └── src/
│   │       ├── schemas/         # Zod schemas (project/version/case/run/result/fix-packet)
│   │       ├── types/           # 通用类型与枚举常量
│   │       └── utils/           # 指纹生成、用例 Diff 计算、Fix Packet Markdown 渲染
│   ├── server/                  # 本地单进程后端服务
│   │   └── src/
│   │       ├── db/              # Drizzle schema、SQLite 初始化与自动迁移
│   │       ├── routes/          # REST API 路由 + SSE 事件端点
│   │       ├── services/        # 多版本聚合、矩阵查询、聚类、门禁计算、Fix Packet 组装
│   │       ├── storage/         # 本地证据文件存储管理
│   │       └── seed/            # 开箱即用的多版本演示种子数据
│   ├── web/                     # React + shadcn/ui 可视化前端
│   │   └── src/
│   │       ├── components/ui/   # shadcn/ui + Radix UI 基础组件
│   │       ├── components/biz/  # 业务组件 (证据抽屉、版本矩阵、Diff 视图、FixPacket 卡片)
│   │       ├── pages/           # 大盘 / 用例库 / 版本矩阵 / 执行记录 / AI 诊断 / AI 对接中心
│   │       └── hooks/           # TanStack Query hooks + SSE 实时订阅
│   ├── cli/                     # 面向本地 AI 编程工具的 CLI 工具
│   │   └── src/
│   │       ├── commands/        # init/server/status/feature/version/case/run/ingest/triage/gate/skill
│   │       ├── adapters/        # playwright.ts / vitest.ts / junit.ts / generic.ts
│   │       └── client.ts        # 本地服务 HTTP 客户端 + 自动读取 .testlens.json
│   └── agent-skill/             # AI 编程工具 Skill 与提示词资产包
│       ├── SKILL.md             # 标准 Skill 定义文件
│       ├── prompts/             # 4 套场景化对接提示词模板
│       └── targets/             # 适配 Claude Code / Cursor / Codex / Antigravity 的安装映射
└── scripts/                     # 构建与单命令本地打包脚本
```

---

## 3. 核心数据库模型设计（SQLite + Drizzle ORM）

共 **11 张核心表**，精准支撑**多版本迭代三层解耦**与**AI 修复闭环**：

| 表名 | 核心字段 | 设计说明 |
| :--- | :--- | :--- |
| `projects` | `id`, `key` (唯一), `name`, `repo_path`, `default_branch`, `created_at` | 多项目隔离，CLI 通过 `project.key` 自动匹配 |
| `features` | `id`, `project_id`, `feature_key`, `parent_id`, `name`, `description`, `sort_order` | 稳定功能树，支持父子层级 |
| `release_versions` | `id`, `project_id`, `version_name`, `parent_version_id`, `status`, `git_branch`, `release_notes` | 版本迭代记录（`v1.0` → `v1.1`），记录继承关系 |
| `test_cases` | `id`, `project_id`, `feature_id`, `case_key`, `current_version_no`, `case_type`, `priority`, `automation_ref`, `source`, `review_status`, `is_stale`, `stale_reason` | 用例稳定实体，跨版本不变；含过期标记 |
| `test_case_versions` | `id`, `case_id`, `version_no`, `title`, `preconditions`, `steps_json`, `expected_result`, `tags_json`, `change_note`, `created_by`, `created_at` | **不可变快照版本**（`@v1, @v2...`），保证历史执行永不失真 |
| `version_case_plans` | `id`, `release_version_id`, `case_id`, `case_version_id`, `scope_role` (`added`/`modified`/`regression`/`deprecated`), `updated_at` | 决定某版本包含哪些用例、锁定哪个用例快照版本及迭代角色 |
| `test_runs` | `id`, `project_id`, `release_version_id`, `round_no`, `run_type` (`full`/`partial`), `git_branch`, `git_commit`, `trigger_source`, `framework`, `status`, `summary_json`, `started_at`, `finished_at` | 版本内执行批次（支持 Full Run 与 Partial Run） |
| `test_results` | `id`, `run_id`, `case_id`, `case_version_id`, `external_id`, `status`, `duration_ms`, `error_signature`, `error_message`, `stack_trace`, `assertion_diff_json`, `console_logs_json`, `network_errors_json`, `triage_status`, `triage_note` | 单条执行结果，强绑定快照与错误指纹、人工裁决 |
| `evidence_artifacts` | `id`, `result_id`, `kind`, `label`, `step_index`, `file_path`, `mime_type`, `size_bytes`, `meta_json` | 关联截图、步骤图、Trace、日志文件 |
| `fix_attempts` | `id`, `project_id`, `release_version_id`, `case_id`, `error_signature`, `from_run_id`, `to_run_id`, `commit_sha`, `agent_name`, `summary`, `outcome`, `created_at` | 追踪 AI 每次修复尝试与验证结果（避免重复踩坑） |
| `quality_gates` | `id`, `project_id`, `name`, `rules_json`, `is_default` | 门禁规则（如 P0 100% 通过、0 回归、0 未处理 Stale） |

### 关键 SQL 设计：Partial Run 下的「版本最新有效状态」
当某版本内跑了 `Round #1 (全量)` 后，AI 只针对失败用例跑了 `Round #2 (局部重跑)`，版本当前状态通过 SQLite 窗口函数精确计算：
```sql
WITH ranked AS (
  SELECT
    tr.*,
    r.round_no,
    ROW_NUMBER() OVER (PARTITION BY tr.case_id ORDER BY r.started_at DESC, tr.id DESC) AS rn
  FROM test_results tr
  JOIN test_runs r ON r.id = tr.run_id
  WHERE r.release_version_id = :versionId
)
SELECT vcp.case_id, vcp.scope_role, vcp.case_version_id, ranked.status AS effective_status, ranked.run_id
FROM version_case_plans vcp
LEFT JOIN ranked ON ranked.case_id = vcp.case_id AND ranked.rn = 1
WHERE vcp.release_version_id = :versionId AND vcp.scope_role != 'deprecated';
```

---

## 4. 本地 AI 编程工具对接方案（CLI + Skill + 提示词）

### 4.1 `testlens` CLI 命令契约（AI 友好、确定性 `--json` 输出）

| 分类 | 命令示例 | 说明 |
| :--- | :--- | :--- |
| **服务与初始化** | `testlens server start [--port 4310]` | 本地单进程启动后端 + Web UI |
| | `testlens init --project <key> --name <name>` | 在被测项目根目录生成 `.testlens.json` |
| | `testlens status --json` | 检查本地服务连通性、当前项目与活跃版本 |
| **版本与功能** | `testlens version create v1.1 --from v1.0 --json` | 从 `v1.0` 切出 `v1.1` 并自动继承回归基线 |
| | `testlens version diff v1.0 v1.1 --json` | 对比两个版本的通过率、新增回归与用例变化 |
| **用例管理** | `testlens case upsert --file cases.json --version v1.1 --json` | 批量创建或自动升级用例快照版本（`@v1→@v2`） |
| | `testlens case list --version v1.1 [--stale] --json` | 拉取版本内用例列表或待复核过期用例 |
| | `testlens case mark-stale TC-0012 --reason "接口入参变更"` | 标记用例过期，提醒人工或 AI 审视 |
| **执行与上报** | `testlens ingest --framework playwright --report ./report.json --version v1.1 [--partial]` | 一键解析测试报告与截图并上报（支持 `vitest`/`junit`/`generic`） |
| | `testlens run diff <runA> <runB> --json` | 对比两次 Run 的修复/回归增量 |
| **AI 修复闭环** | `testlens triage list --version v1.1 --json` | 按错误指纹列出当前版本未解决失败聚类 |
| | `testlens fix-packet --version v1.1 [--cluster <sig> \| --case TC-0012] [--format json\|md]` | **核心命令**：输出高信噪比结构化修复包（含堆栈、断言 Diff、截图路径、人工裁决、历史尝试） |
| | `testlens fix record --case TC-0012 --commit <sha> --summary "..."` | 记录本次 AI 修复动作，串联修复时间线 |
| **门禁与资产** | `testlens gate check --version v1.1 --json` | 检查版本质量门禁（不通过返回退出码 `2`） |
| | `testlens skill install --target <claude\|cursor\|codex\|agents>` | 将内置 `SKILL.md` 一键安装到对应 AI 编程工具目录 |
| | `testlens prompt show <gen-cases\|iterate\|report\|fix-loop>` | 输出即拷即用的对接提示词 |

### 4.2 内置 `SKILL.md` 规范设计（交付到 `packages/agent-skill/SKILL.md`）
`SKILL.md` 将明确约束本地 AI 编程工具的**标准行为协议与反作弊护栏**：
1. **自动发现**：执行前先运行 `testlens status --json` 确认本地平台在线及当前项目/活跃版本。
2. **多版本纪律**：
   - 需求变更导致预期变化时，必须通过 `testlens case upsert` 升级用例版本并填写 `--change-note`，不得静默篡改历史测试。
   - 切新版本前调用 `testlens version create <new> --from <old>` 继承回归基线。
3. **防“测试剧场”铁律**：
   - 当 `fix-packet` 中人工裁决为 `confirmed_bug` 时，**严禁**修改测试断言或加 `.skip` 绕过，只能修复业务代码。
   - 修复后必须真实执行测试并用 `testlens ingest` 上报，再调用 `testlens fix record` 记录修复 Commit。
4. **门禁收尾**：任务结束前必须运行 `testlens gate check --version <ver> --json`，只有门禁通过（或显式汇报阻塞项）才算交付完成。

### 4.3 内置 4 套场景化对接提示词（Web UI 与 CLI 一键复制）
1. **【场景 1：需求转用例入库】**：“阅读 `<PRD路径>`，使用 `testlens` Skill 为版本 `<v1.0>` 拆解正向/边界/异常测试用例，调用 `testlens case upsert` 写入平台并输出用例覆盖摘要。”
2. **【场景 2：版本迭代影响分析】**：“对比 `<v1.0>` 到当前分支的 Git Diff，使用 `testlens` CLI 创建 `<v1.1>` 版本测试计划，识别受影响的旧用例（必要时升级用例快照或标为 Stale），并补充新功能用例。”
3. **【场景 3：执行测试并上报证据】**：“运行项目测试套件（生成报告与失败截图），使用 `testlens ingest` 上报到版本 `<v1.1>`，并汇报当前通过率与失败聚类。”
4. **【场景 4：全自动失败修复闭环】**：“调用 `testlens fix-packet --version <v1.1> --format json` 获取未解决失败包；严格遵守人工裁决与反作弊规范修复根因；重跑受影响测试并通过 `testlens ingest --partial` 上报；调用 `testlens fix record` 记录修复并执行 `testlens gate check` 确认门禁变绿。”

---

## 5. 分阶段全栈开发计划（Phase 0 ~ Phase 6）

### Phase 0：工程初始化与全栈底座
- **核心任务**：
  1. 初始化 pnpm Monorepo（`shared` / `server` / `web` / `cli` / `agent-skill`）与统一 TypeScript 配置。
  2. 在 `packages/shared` 定义全套 Zod Schema 与共享工具函数。
  3. 在 `packages/server` 搭建 Fastify 5 + `better-sqlite3`（WAL）+ Drizzle ORM 11 张表及启动自动迁移。
  4. 在 `packages/web` 初始化 Vite + React 19 + Tailwind CSS v4 + **shadcn/ui + Radix UI** 基础组件集（Button、Card、Badge、Tabs、Table、Sheet、Dialog、Command、Tooltip、DropdownMenu、Select、Switch 等）及暗黑/亮色应用外壳。
- **验收标准**：`pnpm dev` 一键启动前后端；SQLite 自动建表；前端可访问基础布局并切换亮/暗色主题。

### Phase 1：项目、多版本迭代与测试用例管理
- **核心任务**：
  1. 后端实现 `projects`、`features`、`release_versions`（含基于父版本一键继承基线）、`test_cases`、`test_case_versions`（快照升级与版本 Diff）、`version_case_plans`（迭代角色管理）、`Stale` 标记全套 API。
  2. 前端实现：
     - 顶部全局**项目选择器 + 版本选择器 + 新建版本继承弹窗**
     - **测试用例库页面**：左侧可折叠 Feature 树 + 右侧 TanStack Table 高密度列表（筛选优先级/类型/状态/迭代角色/Stale）
     - **用例详情与编辑抽屉（Sheet）**：编辑自动生成新快照版本、查看历史版本列表、**版本 Diff 对比视图**、一键审核（批准/废弃）。
- **验收标准**：完整演练 `v1.0 → v1.1` 版本切出，用例升级 `@v1 → @v2`，Diff 可见，角色标签与 Stale 状态流转正确。

### Phase 2：测试执行上报、证据链存储与实时流
- **核心任务**：
  1. 后端实现 Run 创建/结束、批量 Result 上报、证据文件 Multipart 上传与本地静态读取、SSE 实时推送通道、失败指纹自动生成、Run Diff 与 Version Diff 接口。
  2. 前端实现：
     - **执行记录列表页**（支持按版本过滤、勾选任意两次 Run 发起对比）
     - **单次 Run 详情与实时监控页**：进度条实时更新（SSE）、左侧用例结果树、右侧**富媒体证据链面板**（Assertion Diff 高亮、折叠堆栈、步骤截图时间轴与灯箱放大、Console/Network 错误标签页）
     - **Run Diff / Version Diff 对比页**：清晰分组展示新修复、新回归、持续失败。
- **验收标准**：通过 API 模拟流式上报带截图的失败与通过记录，前端实时刷新，证据灯箱与 Diff 对比展示清晰。

### Phase 3：多版本可视化大盘、演进矩阵与质量门禁
- **核心任务**：
  1. 后端实现基于窗口函数的**版本最新有效状态聚合引擎**、**Feature × Version 演进矩阵查询**、**单条用例跨版本生命周期时间轴查询**、**质量门禁评估引擎**。
  2. 前端实现：
     - **项目质量总览大盘**：KPI 卡片、ECharts 通过率与耗时趋势图、失败原因分布图、质量门禁状态卡片。
     - **功能演进矩阵页（Feature × Version Matrix）**：支持勾选多个版本横向对比，点击任意色块直接拉出对应历史执行的证据抽屉。
     - **用例生命周期时间轴抽屉**：跨版本展示该用例快照变化 + 执行结果 + 修复记录。
- **验收标准**：构建包含 `v1.0 / v1.1 / v1.2`（含 Partial Run）的测试数据，矩阵热力格、覆盖率、门禁计算 100% 精准。

### Phase 4：AI 失败诊断中心、Fix Packet 与人工裁决
- **核心任务**：
  1. 后端实现失败指纹聚类查询、**AI Fix Packet 生成器**（同时支持 JSON 与 Markdown Prompt，自动拼接人工裁决与历史失败尝试）、`fix_attempts` 记录接口、人工裁决接口。
  2. 前端实现：
     - **AI 失败诊断与修复队列页**：按错误聚类折叠展示受影响用例、一键展开查看 **AI Fix Packet** 并复制 Prompt。
     - 人工裁决交互（确认真实 Bug / 用例过期 / Flaky / 豁免 + 备注）。
     - 修复轮次时间线展示（`失败 Run → AI Commit → 复测 Run → 通过`）。
- **验收标准**：多条相同根因失败自动归为一组；人工标记“确认真实 Bug”后，生成的 Fix Packet 自动包含禁止修改断言的强约束说明。

### Phase 5：`testlens` CLI、多框架适配器与 AI Skill / 提示词交付
- **核心任务**：
  1. 实现 `packages/cli` 全部子命令（`server / init / status / feature / version / case / run / ingest / triage / fix-packet / fix / gate / skill / prompt`），统一 `--json` 输出与退出码规范。
  2. 实现 4 个开箱即用的报告解析适配器：`Playwright JSON`（含自动提取并上传截图附件）、`Vitest/Jest JSON`、`Pytest JUnit XML`、`Generic JSON`。
  3. 编写 `packages/agent-skill/SKILL.md` 及 4 套高质量场景对接提示词，实现 `testlens skill install` 自动写入目标 AI 编程工具配置目录。
  4. 前端实现 **「AI 对接中心」页面**：展示本地 CLI 配置命令、各 AI 工具（Claude Code / Cursor / Codex / Antigravity）一键安装 Skill 命令、4 套可自动注入当前项目与版本号的对接提示词卡片。
- **验收标准**：在独立测试目录模拟 AI 编程工具完整跑通 `init → version create → case upsert → ingest (Playwright/Vitest) → fix-packet → fix record → gate check` 全链路。

### Phase 6：单命令本地部署打包、Demo 种子数据与端到端自测（Dogfooding）
- **核心任务**：
  1. 打通单进程生产构建（`packages/server` 托管 `packages/web/dist`），实现 `testlens server start` 一键启动本地完整服务并自动打开浏览器。
  2. 内置丰富的多版本演示种子数据（`testlens seed`，展示完整 `v1.0 → v1.1 → v1.2` 演进矩阵、截图证据与 AI 修复历史），同时支持一键清空新建真实项目。
  3. 为平台本身编写 Vitest 单元测试与 Playwright E2E 测试，并使用 `testlens ingest` 将平台自身的测试结果上报回平台进行真实界面验收（Dogfooding）。
- **验收标准**：零外部依赖一键启动成功；前端无控制台报错；单元测试与 E2E 全绿；CLI + Skill 全流程验证通过。

---

## 6. 关键工程风险与防坑策略

| 风险点 | 应对策略 |
| :--- | :--- |
| Windows 下 `better-sqlite3` 原生模块编译失败 | 优先检查本地 Node LTS 版本与预编译包；若环境缺少构建工具链，无缝降级或直接选用 Node 22+ 原生 `node:sqlite` / `@libsql/client` 本地文件模式，确保零编译痛点 |
| 大量截图导致页面加载卡顿或磁盘膨胀 | 证据表记录尺寸与类型，前端列表懒加载，提供 CLI 过期证据清理命令 `testlens gc --keep-days 30` |
| Playwright/Vitest 报告用例名与平台 `case_key` 匹配不上 | 采用三级自动匹配策略：① 精确匹配 `automation_ref` → ② 解析用例标题中的 `[TC-xxxx]` 标签 → ③ 自动创建待审核草稿用例并标记 `unlinked`，绝不丢弃任何上报结果 |
| AI 编程工具解析 CLI 输出不稳定 | 所有 CLI 命令在传入 `--json` 时严格只向 `stdout` 输出单段合法 JSON，日志与进度仅输出到 `stderr` |
