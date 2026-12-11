# AI 驱动测试可视化平台（TestLens AI）—— 产品需求文档（PRD V1.1）

> **文档状态**：V1.1 评审稿（已整合多版本迭代跟踪模型、shadcn/ui 技术选型、本地部署架构与 AI 编程工具 CLI + Skill 对接规范）  
> **目标形态**：本地优先（Local-First）部署、零外置数据库依赖、人机双视角协同的测试可视化与反馈平台

---

## 1. 产品定位与核心价值

### 1.1 背景与核心痛点
在 AI 编程工具（Claude Code、Cursor、Codex、Antigravity、Windsurf 等）主导研发的模式下，传统测试平台面临四大失配：
1. **迭代极快、回归隐蔽**：AI 单次变更动辄波及几十个文件，人工无法逐行 Review，必须以**测试结果与可视证据链**作为交付验收依据。
2. **多版本演进混乱**：同一个功能在 `v1.0 → v1.1 → v2.0` 中高频调整，传统扁平用例表直接覆盖修改，导致历史测试报告失真、无法定位回归引入版本。
3. **“测试剧场”风险**：AI 同时写业务代码和单测时，容易出现弱断言、过度 Mock、悄悄 `.skip` 等“假绿”行为。
4. **反馈闭环割裂**：测试失败后需要人工从终端/网页复制日志、截图与上下文再贴给 AI 修复，缺少机器可直接消费的 **CLI + Skill + 结构化修复包** 标准通道。

### 1.2 核心定位
**TestLens AI** 是一个**本地运行、面向人类直观验收、面向本地 AI 编程工具通过 CLI 闭环调用**的测试可视化中枢：
- **对人类（开发者 / PM / QA）**：提供现代 DevTool 风格的可视化工作台，清晰展示多版本功能演进矩阵、用例版本 Diff、执行富媒体证据链、失败聚类与发布质量门禁。
- **对本地 AI 编程工具（Coding Agent）**：提供**确定性 CLI 工具（`testlens`）+ 标准化 `SKILL.md` + 场景化对接提示词**，让 AI 无需人工搬运上下文，直接通过终端完成：`同步用例 → 上报测试结果与截图 → 拉取高信噪比 Fix Packet → 修复代码 → 重跑验证 → 检查质量门禁`。

---

## 2. 目标用户与核心角色

| 角色 | 类型 | 核心任务 |
| :--- | :--- | :--- |
| **AI 研发工程师 / 独立开发者** | 人类 | 本地启动平台；审核 AI 生成的用例；查看版本矩阵与失败证据；引导 AI 编程工具按 Skill 自动闭环修复 |
| **项目负责人 / PM** | 人类 | 通过**功能×版本演进矩阵**、UI 截图时间轴、发布门禁报告评估系统真实完成度，无需读代码即可验收 |
| **QA / 测试工程师** | 人类 | 管理基线用例、审核用例版本变更、标记真实缺陷/用例过期/豁免项 |
| **本地 AI 编程工具** | AI | 加载平台提供的 `SKILL.md` 与提示词，通过 `testlens` CLI 读写用例、上报执行结果、拉取失败修复包并提交修复追踪 |

---

## 3. 核心业务闭环

```mermaid
flowchart LR
    A["PRD / 需求迭代 / Git Diff"] -->|"AI 经由 Skill + CLI 同步"| B["多版本测试用例库<br/>(Feature Key + Case Snapshot)"]
    B -->|"切出版本测试计划<br/>(Added/Modified/Regression)"| C["本地执行测试<br/>(Playwright/Vitest/Pytest)"]
    C -->|"testlens ingest 上报<br/>(日志/断言Diff/截图)"| D["本地测试可视化平台<br/>(大盘 / 版本矩阵 / 证据链)"]
    D -->|"门禁通过"| E["人类验收 / 导出报告"]
    D -->|"存在失败"| F["失败指纹聚类 +<br/>AI Fix Packet 生成"]
    F -->|"testlens fix-packet --json"| G["本地 AI 编程工具<br/>修复代码 & 提交记录"]
    G -->|"重跑验证 (Fix Loop)"| C
```

---

## 4. 核心域设计：多版本迭代跟踪模型（P0）

为解决“同一功能多版本持续迭代”的追踪难题，平台采用 **「三层解耦 + 两级迭代 + 有效状态聚合」** 模型：

### 4.1 三层解耦数据模型
1. **稳定标识层（Feature Key & Case Key）**
   - 每个功能模块（如 `FEAT-AUTH`）和每条用例（如 `TC-0042`）拥有不可变的逻辑 Key，跨所有版本保持唯一映射，串联完整演进历史。
2. **用例版本与不可变快照层（Case Versioning & Snapshot）**
   - 当用例因需求变化需要修改步骤或预期结果时，**不覆盖旧内容**，而是生成新快照版本（`@v1 → @v2 → @v3`），记录变更说明与 Diff。
   - **历史保真原则**：每次测试结果（`TestResult`）强绑定执行当刻对应的 `case_version_id`，回看 `v1.0` 报告永远还原当时的断言基准。
3. **版本测试范围层（Release Version & Scope Role）**
   - 维护**主干基线库**，每个新迭代版本（如从 `v1.0` 切出 `v1.1`）自动继承有效基线并支持为每条用例标记**迭代角色**：
     - `Added（新增）`：本版本新增功能对应的新用例
     - `Modified（变更）`：旧用例在本版本升级了快照版本（例如 `@v1 → @v2`）
     - `Regression（回归）`：本版本未改动，但需重跑以防 AI 破坏已有逻辑的基线用例
     - `Deprecated（废弃）`：本版本下线功能对应老用例（旧版本保留记录，新版本不计入执行）

### 4.2 两级迭代与聚合口径
- **大版本演进（Version Level）**：`v1.0 → v1.1 → v1.2 → v2.0`，关注功能扩展、用例演化与跨版本回归。
- **版本内修复微循环（Run Round Level）**：在 `v1.1` 内持续执行 `Round #1 → AI 修复 → Round #2 → AI 修复 → Round #3`。
- **最新有效状态口径（Latest Effective Result）**：
  - 支持 AI 修复后只重跑失败用例（Partial Run）。
  - 平台计算某版本当前健康度时，对版本计划内的每条非废弃用例取其**在该版本下最近一次有效执行结果**，避免部分重跑导致通过率或覆盖率失真。

### 4.3 变更过期检测（Stale Detection）
- 当新版本代码变动或人工/AI 触发变更影响标记时，可将受影响的老用例标为 **`Stale（待复核）`**，在矩阵和列表中高亮提醒人类或 AI 确认“是业务 Bug 还是用例需升级版本”。

---

## 5. 功能需求详述（按模块与优先级）

> 优先级说明：`P0` = MVP 核心必做；`P1` = V1.1 增强；`P2` = V2.0 扩展。

### 模块一：项目与版本迭代管理（Workspace & Releases）
- **多项目工作台（P0）**：本地支持同时管理多个被测系统项目，每个项目可绑定本地代码目录路径、Git 仓库信息与测试框架配置。
- **版本生命周期管理（P0）**：
  - 创建版本（如 `v1.0.0`、`v1.1.0-rc1`），支持指定父版本（继承基线用例计划）。
  - 版本状态流转：`Planning（规划中）` → `Testing（测试中）` → `Released（已发布/锁定）` → `Archived（归档）`。
- **功能模块树（P0）**：按业务域/功能树管理 `Feature`，支持多级目录与用例统计徽标。

### 模块二：多版本测试用例管理（Test Case Management）
- **用例结构化管理（P0）**：
  - 字段包含：`case_key`、标题、所属 Feature、类型（`Unit` / `API` / `E2E` / `Visual` / `AI Eval`）、优先级（`P0~P3`）、前置条件、结构化步骤（Action + Expected）、自动化脚本标识（`automation_ref`）、来源（`AI 生成` / `人工编写` / `人工校准`）、审核状态（`待审核` / `已批准` / `已废弃`）、`Stale` 过期标记。
- **用例版本历史与 Diff（P0）**：
  - 查看单条用例所有快照版本（`@v1, @v2...`），可视化对比任意两个版本的字段与步骤差异。
- **版本测试范围编排（P0）**：
  - 在某个版本下查看/调整纳入该版本的用例清单，筛选 `Added / Modified / Regression / Deprecated` 角色，支持批量从基线导入或标记废弃。
- **批量导入导出与质量体检（P0/P1）**：
  - P0：支持 JSON / YAML / Markdown 批量导入导出，CLI 可直接双向同步。
  - P1：防“测试剧场”静态规则提示（高亮 `.skip` 无原因、空步骤、缺少异常场景用例）。

### 模块三：测试执行采集与富媒体证据链（Execution & Evidence）
- **多框架 CLI 采集与标准化上报（P0）**：
  - 通过 `testlens ingest` 一键解析主流框架测试报告并上传关联证据文件：
    - **Playwright JSON**（含步骤截图、失败截图、Trace 路径、Console/Network 报错）
    - **Vitest / Jest JSON**（含断言 Diff、堆栈、耗时）
    - **Pytest JUnit XML**（含失败输出与堆栈）
    - **Generic TestLens JSON**（供任意语言/自定义测试脚本上报）
- **实时执行反馈流（P0）**：
  - 后端通过 **SSE（Server-Sent Events）** 实时推送执行进度、当前状态计数与最新结果，前端无需手动刷新。
- **证据链可视化工作台（P0）**：
  - **统一结果视图**：按模块、状态（`Passed / Failed / Flaky / Skipped / Blocked`）、耗时、迭代角色筛选。
  - **E2E / UI 证据**：步骤级截图时间轴（Filmstrip）、失败现场截图灯箱放大、Console/Network 错误面板。
  - **API / 单元测试证据**：结构化 Assertion Diff（Expected vs Actual 高亮）、智能折叠外部依赖帧的错误堆栈、原始日志查看。
- **双维度对比（P0）**：
  - **Run Diff**：对比同一版本内两次 Run（如 `Round #1` vs `Round #2`），直观标出 `新修复 / 新回归 / 持续失败 / 新增`。
  - **Version Diff**：对比两个大版本（如 `v1.0` vs `v1.1`），识别跨版本回归风险。

### 模块四：多版本可视化大盘与演进矩阵（Dashboard & Matrix）
- **项目质量大盘（P0）**：
  - 当前选中版本的核心 KPI：最新有效通过率、P0 通过率、未解决失败数、Stale 待复核数、平均修复轮次。
  - ECharts 可视化：近 N 次 Run 通过率/用例规模趋势图、执行耗时趋势、失败根因分布图。
- **功能演进矩阵（Feature × Version Matrix，P0）**：
  - 纵轴：按 Feature 分组的用例清单（带版本角色徽标）
  - 横轴：选定的多个历史及当前版本列（`v1.0 | v1.1 | v1.2 ...`）
  - 单元格：状态色块（Pass / Fail / Flaky / Untested / Deprecated），悬浮显示快照版本号与耗时，点击直接打开对应执行证据抽屉。
- **单条用例生命周期时间轴（Case Timeline，P0）**：
  - 纵向展示单条用例跨越所有版本的演进记录（版本创建 → 升级 `@v2` → 某 Run 失败 → AI 修复 Commit → 验证通过）。
- **质量门禁与报告导出（P0/P1）**：
  - P0：可配置版本门禁规则（如 `P0 用例 100% 通过`、`未解决回归 = 0`），页面与 CLI（`testlens gate check`）共用同一判断引擎。
  - P1：一键导出 Markdown / HTML 验收报告。

### 模块五：AI 失败诊断、人工裁决与 CLI 修复闭环（AI Triage & Agent Loop）
- **失败指纹自动聚类（P0）**：
  - 对同一次 Run 或当前版本的失败结果按错误类型 + 关键堆栈/接口指纹自动聚类，减少噪声。
- **结构化 AI Fix Packet（P0）**：
  - 为每个失败聚类或单条失败用例生成精简、高信噪比的修复任务包（支持 JSON 与 Markdown Prompt 两种格式），包含：
    1. 用例编号、快照版本、业务验收目标与测试步骤
    2. 失败断言 Diff、精简业务代码堆栈
    3. 关键证据摘要（失败截图本地路径、Console/Network 报错）
    4. 关联源码/测试脚本路径（`automation_ref`）
    5. 该问题此前已尝试但未成功的修复记录（防止 AI 原地打转）
    6. 人工裁决批注（如 QA 已注明“这是产品 bug，勿改断言”）
- **修复轮次追踪（Fix Loop Tracker，P0）**：
  - 记录 AI 每次修复尝试（关联失败 Run、提交的 Commit SHA、修改摘要、复测 Run 与结果），可视化展示闭环过程。
- **人工裁决（Human-in-the-Loop，P0）**：
  - 人类可在页面对失败用例标记：`确认真实 Bug`、`用例已过期（需更新用例）`、`Flaky 环境波动`、`已知问题豁免（附理由）`，裁决结果同步进入 `Fix Packet` 约束 AI 行为（例如标记“确认真实 Bug”时，明确禁止 AI 通过修改测试断言来糊弄通过）。

### 模块六：本地 AI 编程工具对接中心（CLI + Skill + Prompts，P0）★ 核心特色
平台在 Web UI 提供专属 **「AI 对接中心（Integrations）」** 页面，并配套 `testlens` CLI 命令，让任意本地 AI 编程工具在 1 分钟内完成接入：
1. **CLI 能力（机器优先）**：
   - 所有查询/写入/门禁命令均提供 `--json` 输出与明确退出码（`0` 成功/通过、`1` 通用错误、`2` 门禁未通过/存在失败）。
   - 自动读取项目根目录 `.testlens.json`（无需每次手传项目 ID 和本地地址）。
2. **标准 Skill 资产（`SKILL.md`）**：
   - 平台内置完整、经过调优的 `SKILL.md`（适配 Claude Code / Codex / Antigravity / Cursor / Windsurf）。
   - 支持通过命令 `testlens skill install --target <claude|cursor|codex|agents>` 一键安装到项目或全局目录。
3. **场景化对接提示词库（One-Click Copy Prompts）**：
   - Web UI 与 CLI 内置 4 套开箱即用的标准提示词模板（自动填入当前项目 Key 与目标版本号）：
     - **提示词 A（新功能用例生成与入库）**：让 AI 读 PRD/代码后生成结构化用例并通过 `testlens case upsert` 入库。
     - **提示词 B（功能版本迭代对齐）**：让 AI 对比 `v1.0 → v1.1` Git Diff，自动识别受影响用例、标记 Stale、升级变更用例并补齐新增用例。
     - **提示词 C（测试执行与证据上报）**：让 AI 运行测试命令并通过 `testlens ingest` 上报结果与截图证据。
     - **提示词 D（失败自动修复与门禁闭环）**：让 AI 调用 `testlens triage fix-packet --json` 拉取失败包 → 修复代码（严禁弱化断言）→ 重跑上报 → 调用 `testlens fix record` 与 `testlens gate check` 直到门禁全绿。

---

## 6. UI/UX 设计与前端技术规范

- **技术栈锁定**：`React 19 + TypeScript + Vite + Tailwind CSS + shadcn/ui + Radix UI`
- **配套专项组件**：
  - 表格与虚拟列表：`@tanstack/react-table`
  - 数据可视化大盘与矩阵：`Apache ECharts`（结合定制高密度矩阵表格）
  - 差异对比：轻量 Diff 高亮组件（展示断言 Diff 与用例版本 Diff）
  - 图标体系：`lucide-react`
- **设计语言与交互准则**：
  - **风格定位**：现代高密度 DevTool 风格（Linear / Vercel / Playwright Trace Viewer 质感），默认支持**亮色 / 暗色模式**一键切换。
  - **布局结构**：左侧固定紧凑导航栏（可折叠）+ 顶部全局上下文栏（项目切换器 + 当前版本选择器 + `Cmd/Ctrl+K` 快捷搜索 + 本地服务连接态指示灯）+ 主内容区 + 右侧滑出式详情/证据抽屉（Sheet/Drawer）。
  - **语义色彩规范**：
    - `Passed`：Emerald 绿
    - `Failed`：Rose 红
    - `Flaky`：Amber 琥珀
    - `Stale`：Violet 紫
    - `Skipped / Deprecated`：Slate 灰

---

## 7. 本地部署架构与非功能需求

### 7.1 本地优先架构原则
- **零外部依赖启动**：无需安装 MySQL/PostgreSQL/Redis/MinIO，开箱即用。
- **单进程统一托管**：本地服务基于 Node.js（Fastify），生产/本地使用模式下**单端口（默认 `http://127.0.0.1:4310`）同时提供 REST API、SSE 流、证据静态资源与前端 Web UI**。
- **本地持久化**：
  - 数据库：**SQLite（WAL 模式）**，默认存储于 `~/.testlens/testlens.db`（支持环境变量自定义路径）。
  - 证据文件：按 `project/run/result` 层次存储于 `~/.testlens/artifacts/`，支持一键清理过期附件。
- **零 LLM Key 可用**：核心管理、多版本追踪、证据可视化、规则指纹聚类、Fix Packet 组装、CLI 与 Skill 闭环完全不依赖外部 LLM API Key；所有智能分析与修复均直接借助用户本地已有的 AI 编程工具完成。

### 7.2 性能与可靠性指标
- 单次导入 2,000 条用例结果耗时 < 1.5s；用例列表与矩阵渲染交互延迟 < 200ms。
- 截图附件默认列表懒加载，灯箱按需加载原图。
- 全量数据支持导出为单份 JSON 快照备份，SQLite 文件可直接复制迁移。

---

## 8. 版本路线图（Roadmap）

| 阶段 | 目标 | 核心交付 |
| :--- | :--- | :--- |
| **MVP（V1.0）** | 跑通「多版本用例管理 → CLI 上报 → 矩阵与证据可视化 → AI Fix Packet 修复闭环」 | 本地单命令启动服务 + shadcn/ui 完整工作台 + 多版本模型（演进矩阵/用例 Diff/Run & Version Diff/最新有效状态）+ Playwright/Vitest/Pytest/JSON 适配器 + `testlens` CLI + 内置 `SKILL.md` 与 4 套对接提示词 + 质量门禁 |
| **V1.1** | 增强分析效率与人机批注 | 截图打点批注（直接写入 Fix Packet）+ 防“测试剧场”自动规则检测 + Markdown/HTML 验收报告一键导出 + 基于本地 Git Diff 的自动 Stale 推荐 |
| **V2.0** | 主动调度与深度评测 | 平台内一键触发本地测试重跑 + 定时回归任务 + LLM/Agent Eval 评测集视图 + 可选团队局域网/Docker 协作模式 |
