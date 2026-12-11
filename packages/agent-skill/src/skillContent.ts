export interface PromptTemplateItem {
  id:
    | 'stage-ideation'
    | 'stage-design'
    | 'stage-plan'
    | 'stage-build'
    | 'gen-cases'
    | 'iterate'
    | 'report'
    | 'fix-loop'
    | 'ai-review'
    | 'stage-release';
  stage?: 'ideation' | 'design' | 'planning' | 'coding' | 'verification' | 'release';
  title: string;
  badge: string;
  description: string;
  template: string;
}

export interface SkillTargetSpec {
  id: 'claude' | 'cursor' | 'codex' | 'agents';
  label: string;
  relativePath: string;
  description: string;
}

export const SKILL_TARGETS: SkillTargetSpec[] = [
  {
    id: 'agents',
    label: 'Universal Agents / Antigravity',
    relativePath: '.agents/skills/vibelens/SKILL.md',
    description: '标准 Agent Skills 目录（适用于 Antigravity / Orca / 通用 Agent）',
  },
  {
    id: 'claude',
    label: 'Claude Code',
    relativePath: '.claude/skills/vibelens/SKILL.md',
    description: 'Claude Code 项目级 Skill 目录',
  },
  {
    id: 'codex',
    label: 'OpenAI Codex CLI',
    relativePath: '.codex/skills/vibelens/SKILL.md',
    description: 'Codex 项目级 Skill 目录',
  },
  {
    id: 'cursor',
    label: 'Cursor Rules',
    relativePath: '.cursor/rules/vibelens.mdc',
    description: 'Cursor 项目规则文件（带 frontmatter）',
  },
];

export const VIBELENS_SKILL_MD = `---
name: vibelens
description: Operate the local VibeLens testing visualization platform via the vibelens CLI for multi-version test case management, automated test report ingestion, failure triage, AI Fix Packet consumption, and release quality gate verification. Use whenever creating/updating test cases, iterating feature versions, reporting Playwright/Vitest/Pytest test runs, or fixing failing tests in a closed loop.
---

# VibeLens — VibeCoding 全生命周期研发与测试闭环 Skill

你正在与本地运行的 **VibeLens（VibeCoding 全生命周期研发中枢）** 协作。所有读写均通过 \`vibelens\` CLI（携带 \`--json\` 参数）完成。

## 0. VibeCoding 6 阶段全生命周期规范（清晰 · 可视化 · 人类友好）

每个版本迭代遵循 **6 个清晰阶段**：\`ideation（需求定界）→ design（架构设计）→ planning（任务拆解）→ coding（AI 编码）→ verification（测试验证）→ release（验收发布）\`。

- **查看当前项目全生命周期状态与待拍板决策**：
  \`\`\`bash
  vibelens lifecycle status --version v1.1 --json
  vibelens decision list --version v1.1 --status pending --json
  \`\`\`
- **更新阶段状态与产出摘要**（让人在看板一眼看懂当前进展）：
  \`\`\`bash
  vibelens lifecycle stage ideation --version v1.1 --status completed --doc docs/PRD.md --summary "已定界 4 个核心模块与非目标范围" --json
  \`\`\`
- **同步与推进开发任务看板（并附上步骤日志、动态 GIF 或界面截图供人类验收）**：
  \`\`\`bash
  vibelens task upsert --file .vibelens-tasks.json --version v1.1 --json
  vibelens task update TASK-01 --version v1.1 --status in_progress --json
  # 方式 A：上传多帧 PNG 自动合成循环动态 GIF（推荐：一条动图展示完整走查交互）
  vibelens task evidence TASK-01 --version v1.1 --title "1440px 与 390px 全流程交互走查" --status passed --log "scrollWidth <= innerWidth, 0 console errors" --frames ./step1.png,./step2.png,./step3.png --delay 1200 --json
  # 方式 B：直接上传已有 .gif 动图 / .png 截图 / .webm/.mp4 录屏
  vibelens task evidence TASK-01 --version v1.1 --title "主流程走查动图" --status passed --screenshot ./walkthrough.gif --json
  # 方式 C：独立合成多帧 PNG 为本地 .gif 文件
  vibelens gif create --frames ./shots-dir --out ./walkthrough.gif --delay 1200 --json
  vibelens task update TASK-01 --version v1.1 --status done --commit <git-sha> --json
  \`\`\`
- **遇需求歧义、重大架构取舍或 PRD-代码冲突时，严禁盲猜，立即发起人类决策卡**：
  \`\`\`bash
  vibelens decision create --version v1.1 --stage design --category architecture --title "选择本地存储引擎" --context "方案 A: SQLite WAL；方案 B: IndexedDB" --recommend "推荐 SQLite WAL，零运维且支持多端 CLI 读写" --json
  \`\`\`
- **记录关键里程碑动态（写入人类可读故事线）**：
  \`\`\`bash
  vibelens note add --version v1.1 --stage coding --title "完成登录与团队邀请主流程联调" --detail "前端表单校验与后端接口已打通，待进入 E2E 验证" --json
  \`\`\`
- **关键节点 Git Checkpoint 提交铁律（防改崩、可随时回滚）**：
  - 每完成一个关键节点（① 需求/架构文档定稿；② 单个独立任务/模块完成并通过构建；③ 测试修复变绿通过门禁；④ 版本正式发布前），**必须立即执行小步 \`git commit\`（并按仓库规范及时 \`git push\`）**，将对应 Commit SHA 写入 \`vibelens task update --commit <sha>\` 或 \`vibelens fix record --commit <sha>\`。
  - 严禁在未提交当前稳定检查点的情况下跨模块大幅重构。

## 1. 先决检查（每次会话开始先执行）

\`\`\`bash
vibelens status --json
\`\`\`

- 若提示缺少 \`.vibelens.json\`，先初始化项目：
  \`\`\`bash
  vibelens init --project <project-key> --name "<项目名称>" --url http://127.0.0.1:4310
  \`\`\`
- 若本地服务未启动，提醒用户运行或后台启动：\`vibelens server start\`。

## 2. 测试设计方法论规范（ISTQB + 风险驱动 + 测试金字塔）

在根据 PRD、接口文档或业务代码设计/生成测试用例时，**禁止凭感觉堆砌重复用例**，必须按需求特征选用对应方法论，并在入库 JSON 中填写 \`designMethod\` 字段：

| 需求特征 | 必选方法论 (\`designMethod\`) | 设计要点 |
| :--- | :--- | :--- |
| 端到端业务流 / 多步交互 | \`scenario\`（场景法） | 覆盖主流程 Happy Path、备选流、超时/断网异常流 |
| 表单输入 / 参数域校验 | \`equivalence_partition\`（等价类划分） | 划分有效等价类 + 无效等价类，消除同质化重复用例 |
| 数值/字数/分页/文件/配额限制 | \`boundary_value\`（边界值分析） | 严格覆盖 \`min-1 / min / max / max+1 / 空值\` |
| 多条件组合 / 权限×规则×开关 | \`decision_table\`（判定表） | 列出条件桩与动作桩，覆盖关键互斥/叠加分支 |
| 审批流 / 订单 / 发布生命周期 | \`state_transition\`（状态转换） | 既测合法迁移，更测**非法跃迁拦截**（如已归档再提交） |
| 多筛选条件 / 多渠道模板组合 | \`pairwise\`（正交/成对组合） | 用最少用例覆盖两两参数组合，防止组合爆炸 |
| 并发 / 幂等 / 冷启动 / 上游失败 | \`error_guessing\`（错误推测） | 专打 AI 编码高发盲区：重复点击、空列表、竞态回滚 |
| 鉴权 / 角色隔离 / 输入安全 | \`security_auth\`（权限与安全） | 未登录、水平/垂直越权（IDOR）、跨租户隔离、XSS |
| 跨版本基线 / 历史缺陷防复发 | \`regression\`（回归与变更影响） | 结合 Git Diff 守护已有能力与历史真实 Bug |

- **测试金字塔分层原则（Testing Trophy）**：纯输入校验、边界值与规则判定表优先下沉为 \`unit\` / \`api\` 用例；跨页面核心业务旅程使用 \`e2e\`，避免全部写成脆弱的 E2E。
- **反用例幻觉护栏（No Source, No Case）**：
  1. **双源交叉**：用 **PRD/需求文档定义业务预期（Expected）**，用 **真实代码定义入口/路由/Schema/选择器（Locator）**；严禁只读业务代码反推预期，把代码本身的 Bug 固化为“正确预期”。
  2. **需求锚点必填**：每条用例入库 JSON 必须填写 \`requirementRef\`（指向具体 PRD 章节、需求编号或业务规则文件，如 \`PRD#3.2 合规分级拦截\`），禁止凭空脑补 PRD 未提及的业务限制。
  3. **歧义先问、冲突标红**：遇到 PRD 未说明的边界或参数约束时，先输出「待确认需求歧义清单」向用户确认；若发现代码实现与 PRD 规则冲突，严禁迁就代码修改预期，必须显式标红「PRD 与代码冲突项」。
- **方法论与需求锚定自检**：用例入库后，运行以下命令检查各功能模块是否缺失必选方法论或存在未锚定用例：
  \`\`\`bash
  vibelens case coverage --version v1.1 --json
  \`\`\`

## 3. 多版本迭代工作流规范（严格遵守 SemVer 2.0.0）

版本号必须遵循 **SemVer 2.0.0（\`vMAJOR.MINOR.PATCH[-prerelease]\`）**，严禁省略修订位（如 \`v0.1\`）或版本号倒退（如在 \`v1.0.0\` 之后切 \`v0.1\`）：
- **\`0.y.z\`（孵化期）**：产品首次正式上线前使用 \`v0.1.0 → v0.2.0\` 迭代，达到 MVP 里程碑后升 \`v1.0.0\`；
- **\`PATCH\`（\`+0.0.1\`）**：仅向下兼容的 Bug 修复、文案/样式微调、热修（\`v1.3.0 → v1.3.1\`）；
- **\`MINOR\`（\`+0.1.0\`）**：向下兼容的新功能模块迭代（\`v1.3.0 → v1.4.0\`）；
- **\`MAJOR\`（\`+1.0.0\`）**：不兼容重构、跨代升级或架构大版本（\`v1.4.0 → v2.0.0\`）；
- **\`-rc.N\`（预发布）**：灰度提测候选版（\`v1.4.0-rc.1\`），验证通过后用 \`--bump graduate\` 晋升正式版 \`v1.4.0\`。

1. **开启新功能迭代版本时**，先用 \`version next\` 查看推荐号，再用 \`--bump\` + \`--release-parent\` 切出新版本（自动继承回归基线，并收口上一版本状态，避免满屏滞留 \`testing\`）：
   \`\`\`bash
   vibelens version next --json
   vibelens version create --bump minor --from v1.3.0 --release-parent --notes "新增核心特性" --json
   # 仅修 Bug 用 --bump patch；治理历史异常版本号用 version update / delete：
   vibelens version update v0.1 --rename v0.1.0 --status archived --json
   \`\`\`
2. **同步或升级测试用例时**，将用例整理为 JSON 数组并通过 CLI 写入（每条务必填写 \`designMethod\` 与 \`requirementRef\`）：
   \`\`\`bash
   vibelens case upsert --file .vibelens-cases.json --version v1.1 --json
   \`\`\`
   - 已有 \`caseKey\` 的用例若步骤或预期变化，平台会自动派生不可变新快照版本（\`@v1 -> @v2\`），请务必填写清晰的 \`changeNote\`。
   - 若某条旧用例受本次需求变更影响、但暂不确定新预期，先标记过期提醒人工审核：
     \`\`\`bash
     vibelens case mark-stale TC-0012 --reason "接口新增必填字段"
     \`\`\`
3. **AI 独立分级评审测试用例**：
   - 用例入库时会按系统设置中的「自动审核策略」自动分流为 \`ai_approved\` 或 \`needs_human\`。
   - 如需执行批量自动初审或以独立 QA Reviewer 角色语义审查待审用例：
     \`\`\`bash
     # 按项目设置策略批量自动初审
     vibelens case review --auto --version v1.1 --json

     # 独立语义评审后写入单条结论（严禁给弱断言用例打 ai_approved）
     vibelens case review TC-0012 --status ai_approved --score 94 --by ai-reviewer --note "覆盖正向与异常边界，断言可验证" --json
     \`\`\`

## 4. 多环境测试执行、本地触发与上报证据

运行项目原生测试套件生成报告后，立即通过 \`ingest\` 按对应环境（\`--env local | dev | staging | prod\`）上报（支持 \`playwright\` / \`vitest\` / \`junit\` / \`generic\`），或直接触发已登记的本地执行器：

\`\`\`bash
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
\`\`\`

## 5. 失败自动修复闭环（核心流程）

当测试存在失败时，严格按以下步骤执行闭环：

1. **拉取失败聚类**：
   \`\`\`bash
   vibelens triage list --version v1.1 --json
   \`\`\`
2. **获取高信噪比 AI Fix Packet**：
   \`\`\`bash
   vibelens fix-packet --version v1.1 --cluster <errorSignature> --format json
   \`\`\`
3. **严格遵守反“测试剧场”铁律**：
   - 检查 Fix Packet 中的 \`triageStatus\` 与 \`guardrailInstruction\`。
   - 当 \`triageStatus == "confirmed_bug"\` 或默认业务缺陷时，**严禁通过弱化断言、Mock 掉核心逻辑或添加 \`.skip\` 让测试变绿**，必须修复应用代码根因。
   - 只有当 \`triageStatus == "outdated_case"\` 或需求确实改变时，才可同步更新测试脚本并调用 \`vibelens case upsert\` 升级用例快照版本。
   - 仔细阅读 \`previousFixAttempts\`，禁止重复已经失败的修复策略。
4. **验证并记录修复轮次**：
   - 修改代码后重跑受影响测试并 \`vibelens ingest --partial\`。
   - 记录本次修复以便平台串联修复时间线：
     \`\`\`bash
     vibelens fix record --version v1.1 --case <TC-KEY> --commit <git-sha> --summary "修复了空指针异常" --json
     \`\`\`
5. **发布前质量门禁检查**：
   \`\`\`bash
   vibelens gate check --version v1.1 --json
   \`\`\`
   - 退出码为 \`0\` 表示门禁通过；退出码为 \`2\` 表示仍有阻塞项，需继续修复或向用户清晰汇报未通过的门禁规则。
`;

export const DEFAULT_METHODOLOGY_SECTION = `   **必选测试设计方法论（每项适用模块必须覆盖，并在 JSON 中标注 \`designMethod\`）**：
   - \`scenario\`（场景法）：端到端业务流（主流程 Happy Path、备选流、超时/断网异常流）
   - \`equivalence_partition\`（等价类划分）：有效等价类 + 无效等价类，消除同质化重复用例
   - \`boundary_value\`（边界值分析）：字数/数值/分页/文件大小等 \`min-1 / min / max / max+1 / 空值\`
   - \`error_guessing\`（错误推测）：并发竞态、重复提交幂等、空态冷启动、上游失败回滚
   - \`security_auth\`（权限与安全）：未登录拦截、越权访问（IDOR/跨团队隔离）、XSS/注入防护
   **按需推荐方法论**：\`decision_table\`(判定表)、\`state_transition\`(状态转换)、\`pairwise\`(正交/成对组合)
   **测试金字塔分层原则（Testing Trophy）**：纯输入校验/算法规则（EP/BVA/判定表）优先下沉到 \`unit\` 或 \`api\`，跨页面核心用户旅程使用 \`e2e\`，避免全部堆砌脆弱的 E2E。
   **反用例幻觉护栏（No Source, No Case）**：① **PRD/需求文档定预期（Expected），真实代码定入口/路由/字段/选择器**，严禁仅靠业务代码反推预期把代码 Bug 固化进测试；② 每条用例必须填写 \`requirementRef\`（指向具体 PRD 章节、需求 ID 或业务规则文件）；③ 对 PRD 未写清的边界或字段限制，**禁止脑补臆测**，必须单独列出「待确认需求歧义清单」；④ 若发现代码实现与 PRD 冲突，严禁迁就代码，必须显式标红「PRD 与代码冲突项」。`;

export const INTEGRATION_PROMPTS: PromptTemplateItem[] = [
  {
    id: 'stage-ideation',
    stage: 'ideation',
    title: '阶段 1：需求定界与功能模块拆解（PRD / Spec）',
    badge: '01 需求定界',
    description: '引导 AI 梳理清晰的人类可读需求边界（做什么 / 不做什么）、拆解功能模块并把歧义上抛给人类确认。',
    template: `请先加载并使用 vibelens Skill，协助我推进项目 \`{{projectKey}}\` 版本 \`{{versionName}}\` 的【阶段 1：需求定界（ideation）】：
1. 运行 \`vibelens status --json\` 与 \`vibelens lifecycle status --version {{versionName}} --json\` 检查当前项目状态。
2. 阅读我提供的想法 / 需求文档 / 现有代码，用清晰易懂的中文输出本版本规格说明：
   - 本版本核心目标（解决什么问题）与明确非目标（Out of Scope，不做哪些内容）
   - 拆解为清晰的功能模块列表（featureKey + 模块名 + 一句话说明）
   - 每个模块的核心验收标准（AC）
3. 对任何存在歧义的业务边界，**严禁自行脑补**，直接调用：
   \`vibelens decision create --version {{versionName}} --stage ideation --category requirement --title "<歧义标题>" --context "<背景与可选方案>" --recommend "<推荐方案>" --json\`
4. 将需求摘要同步到平台阶段卡片：
   \`vibelens lifecycle stage ideation --version {{versionName}} --status waiting_human --doc "<PRD路径>" --summary "<精简人类可读摘要>" --json\`
5. 向我汇报本阶段产出与需要我拍板的决策项。`,
  },
  {
    id: 'stage-design',
    stage: 'design',
    title: '阶段 2：架构与交互方案设计（Design & ADR）',
    badge: '02 架构设计',
    description: '在写代码前先敲定数据模型、接口契约、页面结构与关键技术取舍，记录 ADR 防止后期大规模返工。',
    template: `请使用 vibelens Skill 推进项目 \`{{projectKey}}\` 版本 \`{{versionName}}\` 的【阶段 2：架构与交互方案（design）】：
1. 先运行 \`vibelens decision list --version {{versionName}} --json\` 确认上一阶段所有需求决策的最终结论。
2. 结合当前仓库结构与需求，输出面向人类易读的轻量设计方案：
   - 核心数据模型 / 表结构变更
   - 关键 API / CLI 契约
   - 核心页面信息架构与用户操作流
   - 关键风险点与降级策略
3. 如存在需要权衡的技术选型或 UX 方案（如存储方案、权限粒度、交互模式），调用 \`vibelens decision create --stage design --category architecture\` 供我快速拍板。
4. 更新设计阶段状态：
   \`vibelens lifecycle stage design --version {{versionName}} --status waiting_human --doc "<设计文档路径>" --summary "<核心架构要点>" --json\`
5. 等我确认方案后再进入任务拆解与编码。`,
  },
  {
    id: 'stage-plan',
    stage: 'planning',
    title: '阶段 3：小步任务拆解与开发计划（Task Breakdown）',
    badge: '03 任务拆解',
    description: '把当前版本拆成可独立验证的小步任务卡片，绑定到功能模块与验收要点，实时同步到任务看板。',
    template: `请使用 vibelens Skill 推进项目 \`{{projectKey}}\` 版本 \`{{versionName}}\` 的【阶段 3：任务拆解（planning）】：
1. 阅读已确认的需求与设计方案，按功能模块（featureKey）拆解出小步、可独立验证的开发任务列表（每条任务聚焦 1 个明确交付点）。
2. 将任务整理为 \`.vibelens-tasks.json\`（包含 taskKey、featureKey、stageId、title、description、acceptanceCriteria、priority、ownerType），调用：
   \`vibelens task upsert --file .vibelens-tasks.json --version {{versionName}} --json\`
3. 更新规划阶段状态：
   \`vibelens lifecycle stage planning --version {{versionName}} --status completed --summary "已拆解 N 条可验收开发任务，P0 优先顺序已排定" --json\`
4. 给我展示清晰的开发排期顺序（先做哪些 P0 任务、每步验收看什么）。`,
  },
  {
    id: 'stage-build',
    stage: 'coding',
    title: '阶段 4：VibeCoding 编码与实时进度同步',
    badge: '04 AI 编码',
    description: '让 AI 按任务看板逐项推进编码，每完成一项自动同步状态、Commit 与人话里程碑；遇阻即上抛决策。',
    template: `请使用 vibelens Skill 进入项目 \`{{projectKey}}\` 版本 \`{{versionName}}\` 的【阶段 4：AI 编码实现（coding）】：
1. 运行 \`vibelens task list --version {{versionName}} --json\` 和 \`vibelens decision list --version {{versionName}} --status pending --json\`：
   - 若仍有阻塞当前任务的待拍板决策，先提醒我拍板，严禁盲猜。
2. 标记编码阶段为进行中，并按 P0 → P1 顺序逐个认领任务：
   - 开始任务：\`vibelens task update <taskKey> --version {{versionName}} --status in_progress --json\`
   - 完成实现并自测构建后：**立即创建 Git Checkpoint 提交（\`git commit\`，按需 \`git push\`）**，并将 Commit SHA 回写任务：\`vibelens task update <taskKey> --version {{versionName}} --status in_review --commit <git-sha> --json\`（或直接标记 done）
   - 遇到无法推进的外部依赖/需求冲突：标记 \`blocked\` 写明 \`--blocker\` 并创建决策卡。
3. 每完成一个关键里程碑，写入一条人话进度动态：
   \`vibelens note add --version {{versionName}} --stage coding --title "<完成了什么>" --detail "<人类可直观体验的改动>" --json\`
4. 全部核心任务完成后，汇报改动摘要与可体验入口，准备进入【阶段 5：自动化验证】。`,
  },
  {
    id: 'gen-cases',
    stage: 'verification',
    title: '阶段 5A：基于测试方法论的需求拆解与用例入库',
    badge: '05 测试设计',
    description: '按 ISTQB 经典黑盒方法论 + 风险驱动 + 反幻觉需求锚点拆解用例，输出覆盖矩阵并同步至平台。',
    template: `请先加载并使用 vibelens Skill。
1. 运行 \`vibelens status --json\` 确认本地 VibeLens 服务已连接，目标项目为 \`{{projectKey}}\`，目标版本为 \`{{versionName}}\`。
2. 同时读取 **PRD/需求规格文档** 与 **真实业务代码（路由/Schema/组件）**，**先按功能模块（featureKey）输出「测试设计覆盖矩阵」与「待确认需求歧义 / PRD-代码冲突清单」**，严格遵守以下项目测试方法论基线与反幻觉护栏：
{{methodologySection}}
3. 将用例整理为 JSON 文件（必须包含 caseKey、featureKey、title、caseType、priority、designMethod、requirementRef、automationRef、preconditions、steps、expectedResult、changeNote），执行：
   \`vibelens case upsert --file .vibelens-cases.json --version {{versionName}} --json\`
4. 运行 \`vibelens case coverage --version {{versionName}} --json\` 检查各功能模块的方法论覆盖率与需求锚定率（groundedRate），若有缺失必选维度或无需求依据的用例则修正后再入库。
5. 最后汇总：已入库用例数量、各测试方法论分布、需求锚定率、测试分层（Unit/API/E2E）占比、P0 核心覆盖点，以及任何需要我拍板的需求歧义或 PRD-代码冲突项。`,
  },
  {
    id: 'iterate',
    stage: 'planning',
    title: '多版本迭代变更影响分析（跨版本对齐）',
    badge: '版本演进',
    description: '功能从旧版本迭代到新版本时，让 AI 结合 Git Diff 自动继承回归基线、标记过期用例并升级变更用例。',
    template: `请使用 vibelens Skill 执行多版本测试迭代对齐：
1. 基于基线版本 \`{{baseVersion}}\` 创建新版本 \`{{versionName}}\`（若已存在则跳过）：
   \`vibelens version create {{versionName}} --from {{baseVersion}} --json\`
2. 运行 \`vibelens case list --version {{versionName}} --json\` 获取继承的基线用例，结合当前分支相对 \`{{baseVersion}}\` 的 Git Diff 分析变更影响：
   - 对行为已改变的旧用例：保留原 caseKey，通过 \`vibelens case upsert\` 升级新快照版本并写清 changeNote；
   - 对受波及但不确定是否符合新预期的旧用例：调用 \`vibelens case mark-stale <caseKey> --reason "..."\` 提醒人工复核；
   - 对新增需求：补充新用例（scopeRole=added）。
3. 输出本次 \`{{baseVersion}} -> {{versionName}}\` 的影响分析清单（新增 / 变更 / 回归 / 待复核）。`,
  },
  {
    id: 'report',
    stage: 'verification',
    title: '阶段 5B：自动化执行并上报富媒体证据',
    badge: '05 执行上报',
    description: '让 AI 运行 Playwright / Vitest / Pytest 测试，自动采集结果与失败截图并推送至本地可视化看板。',
    template: `请使用 vibelens Skill 执行测试并上报结果到项目 \`{{projectKey}}\` 的版本 \`{{versionName}}\`：
1. 执行本项目的自动化测试命令，并输出 JSON/JUnit 格式报告（例如 Playwright JSON 报告或 Vitest JSON 报告）。
2. 调用 \`vibelens ingest --framework <playwright|vitest|junit|generic> --report <报告路径> --version {{versionName}} --json\` 上报结果与截图证据。
3. 调用 \`vibelens gate check --version {{versionName}} --json\` 检查当前版本质量门禁，并向我汇报：总通过率、P0 通过率、新增回归项及可视化平台访问地址（{{serverUrl}}）。`,
  },
  {
    id: 'fix-loop',
    stage: 'verification',
    title: '阶段 5C：AI 失败诊断与自动修复闭环',
    badge: '05 修复闭环',
    description: '让 AI 直接拉取平台生成的高信噪比 Fix Packet，严守反作弊护栏修复代码、局部重跑并验证质量门禁。',
    template: `请使用 vibelens Skill 进入失败自动修复闭环（项目 \`{{projectKey}}\` / 版本 \`{{versionName}}\`）：
1. 执行 \`vibelens triage list --version {{versionName}} --json\` 查看未解决的失败聚类。
2. 对每个未解决聚类，拉取结构化修复包：
   \`vibelens fix-packet --version {{versionName}} --cluster <errorSignature> --format json\`
3. 严格遵守 Fix Packet 中的 guardrailInstruction 与人工裁决：
   - 严禁通过弱化断言、Mock 核心逻辑或 .skip 来伪造通过；
   - 检查 previousFixAttempts，避免重复失败方案；
   - 修复业务代码根因后，仅重跑受影响测试并用 \`vibelens ingest --partial\` 上报。
4. 调用 \`vibelens fix record --version {{versionName}} --case <caseKey> --commit <sha> --summary "<修复说明>"\` 记录修复轮次。
5. 重复上述过程直至 \`vibelens gate check --version {{versionName}} --json\` 返回通过（退出码 0），并向我汇报每一轮的修复摘要。`,
  },
  {
    id: 'ai-review',
    stage: 'verification',
    title: 'AI 独立评审测试用例（降本提效）',
    badge: 'AI 审核',
    description: '让 AI 切换为独立 QA Reviewer 角色对照 PRD 与方法论基线审查待审用例，达标自动放行、高风险升级人工复核。',
    template: `请你切换为【独立 QA 评审专家（Reviewer）】角色，使用 vibelens Skill 审核项目 \`{{projectKey}}\` 版本 \`{{versionName}}\` 的测试用例：
1. 先运行 \`vibelens case review --auto --version {{versionName}} --json\` 按项目系统设置的自动审核策略完成规则初审。
2. 运行 \`vibelens case coverage --version {{versionName}} --json\` 检查各功能模块是否存在**测试方法论覆盖盲区**（例如缺少边界值、状态非法跃迁、越权安全或错误推测用例）。
3. 再拉取仍处于 \`pending\` 或 \`needs_human\` 状态的用例：
   \`vibelens case list --version {{versionName}} --json\`
4. 对照当前 PRD、业务代码与测试方法论基线，逐条检查是否存在“测试剧场”或“AI 幻觉用例”（弱断言、无 \`requirementRef\` 凭空脑补需求、把代码 Bug 当预期、遗漏边界/权限、重复等价类）：
   - 质量达标的非阻断用例：调用 \`vibelens case review <caseKey> --status ai_approved --score <0-100> --by ai-reviewer --note "<评审要点>" --json\`
   - 存在明显缺陷的用例：调用 \`vibelens case review <caseKey> --status rejected --score <0-100> --by ai-reviewer --note "<打回原因与修改建议>" --json\`
   - 涉及核心资金/合规/安全且需人拍板的用例：保留 \`needs_human\` 并写入简明风险提示，同时附上方法论缺失建议，汇总成精简清单给我快速拍板。`,
  },
  {
    id: 'stage-release',
    stage: 'release',
    title: '阶段 6：版本验收总结与发布准备（Release）',
    badge: '06 验收发布',
    description: '核验任务完成度、未决决策与质量门禁，生成面向人类易读的交付验收总结与更新日志。',
    template: `请使用 vibelens Skill 协助我完成项目 \`{{projectKey}}\` 版本 \`{{versionName}}\` 的【阶段 6：人类验收与发布准备（release）】：
1. 运行 \`vibelens lifecycle status --version {{versionName}} --json\` 与 \`vibelens gate check --version {{versionName}} --json\` 检查是否存在未完成 P0 任务、待拍板决策或门禁失败项。
2. 结合已完成任务与关键决策，用清晰的人话整理本版本的交付摘要（新增功能、关键修复、已知限制与体验路径）。
3. 更新发布阶段摘要并提交人类验收：
   \`vibelens lifecycle stage release --version {{versionName}} --status waiting_human --summary "<面向人类的版本更新日志>" --json\`
4. 确认当前关键变更均已完成 \`git commit\` 与推送（工作区干净），告知我可以在可视化平台的「发布与验收中心」（{{serverUrl}}/release）审阅完整交付报告并一键标记为正式发布。`,
  },
];

export function renderPromptTemplate(
  promptId: PromptTemplateItem['id'],
  vars: {
    projectKey?: string;
    versionName?: string;
    baseVersion?: string;
    serverUrl?: string;
    methodologySection?: string;
  } = {},
): string {
  const item = INTEGRATION_PROMPTS.find((p) => p.id === promptId);
  if (!item) {
    throw new Error(`Unknown prompt template: ${promptId}`);
  }
  return item.template
    .replaceAll('{{projectKey}}', vars.projectKey || 'demo-app')
    .replaceAll('{{versionName}}', vars.versionName || 'v1.1.0')
    .replaceAll('{{baseVersion}}', vars.baseVersion || 'v1.0.0')
    .replaceAll('{{serverUrl}}', vars.serverUrl || 'http://127.0.0.1:4310')
    .replaceAll('{{methodologySection}}', vars.methodologySection || DEFAULT_METHODOLOGY_SECTION);
}

export const ALWAYS_ON_BLOCK_START = '<!-- VIBELENS:AUTO-SYNC:START -->';
export const ALWAYS_ON_BLOCK_END = '<!-- VIBELENS:AUTO-SYNC:END -->';

export function renderAlwaysOnAgentRules(): string {
  return `${ALWAYS_ON_BLOCK_START}
## VibeLens — 全生命周期自动同步协议（Always-On）

本仓库已接入本地 **VibeLens 全生命周期研发与测试可视化平台**（通过 \`vibelens\` CLI 通信，所有命令加 \`--json\`）。**无需等待用户手动粘贴提示词**，请按以下触发规则主动保持平台同步：

1. **开始任何新需求或开发任务前（含 SemVer 2.0.0 版本规范）**：
   - 运行 \`vibelens lifecycle status --json\` 与 \`vibelens decision list --status pending --json\`。
   - 若存在待人类拍板的决策，先向用户确认，严禁盲猜。
   - 开启新迭代时必须先运行 \`vibelens version next --json\`，按 **SemVer 2.0.0**（修 Bug 用 \`--bump patch\`，新功能用 \`--bump minor\`，大重构用 \`--bump major\`，孵化期用 \`0.y.z\`）配合 \`--release-parent\` 切版，禁止手造缺位版本号或倒退版本号。
2. **需求定界 / 架构设计 / 遇歧义或 PRD-代码冲突时**：
   - 严禁脑补未在 PRD 中出现的业务规则；遇到歧义或冲突立即运行：
     \`vibelens decision create --stage <ideation|design|coding> --category <requirement|architecture|conflict> --title "<标题>" --context "<方案对比>" --recommend "<建议>" --json\`
   - 阶段产出定稿后用 \`vibelens lifecycle stage <stageId> --status waiting_human --summary "<人话摘要>" --json\` 更新看板。
3. **拆解与推进编码任务时**：
   - 拆解小步任务同步至看板：\`vibelens task upsert --file .vibelens-tasks.json --json\`；开始/完成时用 \`vibelens task update <TASK-XX> --status <in_progress|in_review|done> --commit <sha> --json\`。
   - **关键节点及时 \`git commit\`**，并在 Commit Message 中带上任务编号（如 \`feat(TASK-03): 完成合规改写接口\`），Git Hook 会自动同步故事线与任务状态。
4. **编写或运行测试时（遵循测试方法论 + 反幻觉护栏）**：
   - 生成测试用例必须标注 \`designMethod\`（EP/BVA/场景法/判定表/状态转换/权限安全等）与 \`requirementRef\`（PRD/规则依据），并运行 \`vibelens case coverage --json\` 自检盲区。
   - 测试执行完成后运行 \`vibelens sync --json\`（自动识别最新 Playwright/Vitest/JUnit 报告并上报证据、GIF 动图、录屏与截图）；任务/决策的关键界面走查优先用 \`vibelens task evidence <TASK-XX> --title "..." --log "..." --frames a.png,b.png,c.png --delay 1200\` 自动合成循环 GIF 动图（或 \`--screenshot <gif/png/webm路径>\`，决策同样支持 \`vibelens decision evidence <DEC-XX>\`）供人类直观验收。
   - 修复失败用例前先拉取 \`vibelens fix-packet\`，**严禁弱化断言、Mock 核心逻辑或 \`.skip\` 伪造通过**。
${ALWAYS_ON_BLOCK_END}`;
}

export function renderCursorRuleMdc(): string {
  return `---
description: VibeLens local VibeCoding full-lifecycle auto-sync protocol & anti-test-theater guardrails
globs:
alwaysApply: true
---

${VIBELENS_SKILL_MD.replace(/^---[\s\S]*?---\s*/, '')}`;
}
