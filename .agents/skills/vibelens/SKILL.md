---
name: vibelens
description: Operate the local VibeLens testing visualization platform via the vibelens CLI for multi-version test case management, automated test report ingestion, failure triage, AI Fix Packet consumption, and release quality gate verification. Use whenever creating/updating test cases, iterating feature versions, reporting Playwright/Vitest/Pytest test runs, or fixing failing tests in a closed loop.
---

# VibeLens — VibeCoding 全生命周期研发与测试闭环 Skill

你正在与本地运行的 **VibeLens（VibeCoding 全生命周期研发中枢）** 协作。所有读写均通过 `vibelens` CLI（携带 `--json` 参数）完成。

## 0. VibeCoding 6 阶段全生命周期规范（清晰 · 可视化 · 人类友好）

每个版本迭代遵循 **6 个清晰阶段**：`ideation（需求定界）→ design（架构设计）→ planning（任务拆解）→ coding（AI 编码）→ verification（测试验证）→ release（验收发布）`。

- **查看当前项目全生命周期状态与待拍板决策**：
  ```bash
  vibelens lifecycle status --version v1.1 --json
  vibelens decision list --version v1.1 --status pending --json
  ```
- **更新阶段状态与产出摘要**（让人在看板一眼看懂当前进展）：
  ```bash
  vibelens lifecycle stage ideation --version v1.1 --status completed --doc docs/PRD.md --summary "已定界 4 个核心模块与非目标范围" --json
  ```
- **同步与推进开发任务看板（并附上步骤日志、动态 GIF 或界面截图供人类验收）**：
  ```bash
  vibelens task upsert --file .vibelens-tasks.json --version v1.1 --json
  vibelens task update TASK-01 --version v1.1 --status in_progress --json
  # 方式 A：上传多帧 PNG 自动合成循环动态 GIF（推荐：一条动图展示完整走查交互）
  vibelens task evidence TASK-01 --version v1.1 --title "1440px 与 390px 全流程交互走查" --status passed --log "scrollWidth <= innerWidth, 0 console errors" --frames ./step1.png,./step2.png,./step3.png --delay 1200 --json
  # 方式 B：直接上传已有 .gif 动图 / .png 截图 / .webm/.mp4 录屏
  vibelens task evidence TASK-01 --version v1.1 --title "主流程走查动图" --status passed --screenshot ./walkthrough.gif --json
  # 方式 C：独立合成多帧 PNG 为本地 .gif 文件
  vibelens gif create --frames ./shots-dir --out ./walkthrough.gif --delay 1200 --json
  vibelens task update TASK-01 --version v1.1 --status done --commit <git-sha> --json
  ```
- **遇需求歧义、重大架构取舍或 PRD-代码冲突时，严禁盲猜，立即发起人类决策卡**：
  ```bash
  vibelens decision create --version v1.1 --stage design --category architecture --title "选择本地存储引擎" --context "方案 A: SQLite WAL；方案 B: IndexedDB" --recommend "推荐 SQLite WAL，零运维且支持多端 CLI 读写" --json
  ```
- **记录关键里程碑动态（写入人类可读故事线）**：
  ```bash
  vibelens note add --version v1.1 --stage coding --title "完成登录与团队邀请主流程联调" --detail "前端表单校验与后端接口已打通，待进入 E2E 验证" --json
  ```
- **关键节点 Git Checkpoint 提交铁律（防改崩、可随时回滚）**：
  - 每完成一个关键节点（① 需求/架构文档定稿；② 单个独立任务/模块完成并通过构建；③ 测试修复变绿通过门禁；④ 版本正式发布前），**必须立即执行小步 `git commit`（并按仓库规范及时 `git push`）**，将对应 Commit SHA 写入 `vibelens task update --commit <sha>` 或 `vibelens fix record --commit <sha>`。
  - 严禁在未提交当前稳定检查点的情况下跨模块大幅重构。

## 1. 先决检查（每次会话开始先执行）

```bash
vibelens status --json
```

- 若提示缺少 `.vibelens.json`，先初始化项目：
  ```bash
  vibelens init --project <project-key> --name "<项目名称>" --url http://127.0.0.1:4310
  ```
- 若本地服务未启动，提醒用户运行或后台启动：`vibelens server start`。

## 2. 测试设计方法论规范（ISTQB + 风险驱动 + 测试金字塔）

在根据 PRD、接口文档或业务代码设计/生成测试用例时，**禁止凭感觉堆砌重复用例**，必须按需求特征选用对应方法论，并在入库 JSON 中填写 `designMethod` 字段：

| 需求特征 | 必选方法论 (`designMethod`) | 设计要点 |
| :--- | :--- | :--- |
| 端到端业务流 / 多步交互 | `scenario`（场景法） | 覆盖主流程 Happy Path、备选流、超时/断网异常流 |
| 表单输入 / 参数域校验 | `equivalence_partition`（等价类划分） | 划分有效等价类 + 无效等价类，消除同质化重复用例 |
| 数值/字数/分页/文件/配额限制 | `boundary_value`（边界值分析） | 严格覆盖 `min-1 / min / max / max+1 / 空值` |
| 多条件组合 / 权限×规则×开关 | `decision_table`（判定表） | 列出条件桩与动作桩，覆盖关键互斥/叠加分支 |
| 审批流 / 订单 / 发布生命周期 | `state_transition`（状态转换） | 既测合法迁移，更测**非法跃迁拦截**（如已归档再提交） |
| 多筛选条件 / 多渠道模板组合 | `pairwise`（正交/成对组合） | 用最少用例覆盖两两参数组合，防止组合爆炸 |
| 并发 / 幂等 / 冷启动 / 上游失败 | `error_guessing`（错误推测） | 专打 AI 编码高发盲区：重复点击、空列表、竞态回滚 |
| 鉴权 / 角色隔离 / 输入安全 | `security_auth`（权限与安全） | 未登录、水平/垂直越权（IDOR）、跨租户隔离、XSS |
| 跨版本基线 / 历史缺陷防复发 | `regression`（回归与变更影响） | 结合 Git Diff 守护已有能力与历史真实 Bug |

- **测试金字塔分层原则（Testing Trophy）**：纯输入校验、边界值与规则判定表优先下沉为 `unit` / `api` 用例；跨页面核心业务旅程使用 `e2e`，避免全部写成脆弱的 E2E。
- **反用例幻觉护栏（No Source, No Case）**：
  1. **双源交叉**：用 **PRD/需求文档定义业务预期（Expected）**，用 **真实代码定义入口/路由/Schema/选择器（Locator）**；严禁只读业务代码反推预期，把代码本身的 Bug 固化为“正确预期”。
  2. **需求锚点必填**：每条用例入库 JSON 必须填写 `requirementRef`（指向具体 PRD 章节、需求编号或业务规则文件，如 `PRD#3.2 合规分级拦截`），禁止凭空脑补 PRD 未提及的业务限制。
  3. **歧义先问、冲突标红**：遇到 PRD 未说明的边界或参数约束时，先输出「待确认需求歧义清单」向用户确认；若发现代码实现与 PRD 规则冲突，严禁迁就代码修改预期，必须显式标红「PRD 与代码冲突项」。
- **方法论与需求锚定自检**：用例入库后，运行以下命令检查各功能模块是否缺失必选方法论或存在未锚定用例：
  ```bash
  vibelens case coverage --version v1.1 --json
  ```

## 3. 多版本迭代工作流规范（严格遵守 SemVer 2.0.0）

版本号必须遵循 **SemVer 2.0.0（`vMAJOR.MINOR.PATCH[-prerelease]`）**，严禁省略修订位（如 `v0.1`）或版本号倒退（如在 `v1.0.0` 之后切 `v0.1`）：
- **`0.y.z`（孵化期）**：产品首次正式上线前使用 `v0.1.0 → v0.2.0` 迭代，达到 MVP 里程碑后升 `v1.0.0`；
- **`PATCH`（`+0.0.1`）**：仅向下兼容的 Bug 修复、文案/样式微调、热修（`v1.3.0 → v1.3.1`）；
- **`MINOR`（`+0.1.0`）**：向下兼容的新功能模块迭代（`v1.3.0 → v1.4.0`）；
- **`MAJOR`（`+1.0.0`）**：不兼容重构、跨代升级或架构大版本（`v1.4.0 → v2.0.0`）；
- **`-rc.N`（预发布）**：灰度提测候选版（`v1.4.0-rc.1`），验证通过后用 `--bump graduate` 晋升正式版 `v1.4.0`。

1. **开启新功能迭代版本时**，先用 `version next` 查看推荐号，再用 `--bump` + `--release-parent` 切出新版本（自动继承回归基线，并收口上一版本状态，避免满屏滞留 `testing`）：
   ```bash
   vibelens version next --json
   vibelens version create --bump minor --from v1.3.0 --release-parent --notes "新增核心特性" --json
   # 仅修 Bug 用 --bump patch；治理历史异常版本号用 version update / delete：
   vibelens version update v0.1 --rename v0.1.0 --status archived --json
   ```
2. **同步或升级测试用例时**，将用例整理为 JSON 数组并通过 CLI 写入（每条务必填写 `designMethod` 与 `requirementRef`）：
   ```bash
   vibelens case upsert --file .vibelens-cases.json --version v1.1 --json
   ```
   - 已有 `caseKey` 的用例若步骤或预期变化，平台会自动派生不可变新快照版本（`@v1 -> @v2`），请务必填写清晰的 `changeNote`。
   - 若某条旧用例受本次需求变更影响、但暂不确定新预期，先标记过期提醒人工审核：
     ```bash
     vibelens case mark-stale TC-0012 --reason "接口新增必填字段"
     ```
3. **AI 独立分级评审测试用例**：
   - 用例入库时会按系统设置中的「自动审核策略」自动分流为 `ai_approved` 或 `needs_human`。
   - 如需执行批量自动初审或以独立 QA Reviewer 角色语义审查待审用例：
     ```bash
     # 按项目设置策略批量自动初审
     vibelens case review --auto --version v1.1 --json

     # 独立语义评审后写入单条结论（严禁给弱断言用例打 ai_approved）
     vibelens case review TC-0012 --status ai_approved --score 94 --by ai-reviewer --note "覆盖正向与异常边界，断言可验证" --json
     ```

## 4. 多环境测试执行、本地触发与上报证据

运行项目原生测试套件生成报告后，立即通过 `ingest` 按对应环境（`--env local | dev | staging | prod`）上报（支持 `playwright` / `vitest` / `junit` / `generic`），或直接触发已登记的本地执行器：

```bash
# 本地全量回归上报（默认 --env local）
vibelens ingest --framework playwright --report ./playwright-report.json --version v1.1.0 --env local --json

# 预发环境 Staging 验证上报
vibelens ingest --framework vitest --report ./vitest-report.json --version v1.1.0 --env staging --json

# 修复后局部重跑上报（保留本版本其他用例最新有效状态）
vibelens ingest --framework vitest --report ./vitest-report.json --version v1.1.0 --env local --partial --json

# 查看多环境列表或一键触发已登记的本地执行器
vibelens env list --json
vibelens runner list --json
vibelens runner run vitest-unit --env staging --version v1.1.0 --json
```

## 5. 失败自动修复闭环（核心流程）

当测试存在失败时，严格按以下步骤执行闭环：

1. **拉取失败聚类**：
   ```bash
   vibelens triage list --version v1.1 --json
   ```
2. **获取高信噪比 AI Fix Packet**：
   ```bash
   vibelens fix-packet --version v1.1 --cluster <errorSignature> --format json
   ```
3. **严格遵守反“测试剧场”铁律**：
   - 检查 Fix Packet 中的 `triageStatus` 与 `guardrailInstruction`。
   - 当 `triageStatus == "confirmed_bug"` 或默认业务缺陷时，**严禁通过弱化断言、Mock 掉核心逻辑或添加 `.skip` 让测试变绿**，必须修复应用代码根因。
   - 只有当 `triageStatus == "outdated_case"` 或需求确实改变时，才可同步更新测试脚本并调用 `vibelens case upsert` 升级用例快照版本。
   - 仔细阅读 `previousFixAttempts`，禁止重复已经失败的修复策略。
4. **验证并记录修复轮次**：
   - 修改代码后重跑受影响测试并 `vibelens ingest --partial`。
   - 记录本次修复以便平台串联修复时间线：
     ```bash
     vibelens fix record --version v1.1 --case <TC-KEY> --commit <git-sha> --summary "修复了空指针异常" --json
     ```
5. **发布前质量门禁检查**：
   ```bash
   vibelens gate check --version v1.1 --json
   ```
   - 退出码为 `0` 表示门禁通过；退出码为 `2` 表示仍有阻塞项，需继续修复或向用户清晰汇报未通过的门禁规则。
