<div align="center">

# 🔍 VibeLens

### 本地优先的 VibeCoding 全生命周期研发与 AI 测试可视化中枢

**别再盲信 AI 编程工具的一句“测试已全部通过”。**  
可视化掌控你的整个 AI 研发流程、交互式四级项目状态脑图、多版本 SemVer 测试演进矩阵、GIF 执行回放与 AI Fix Packet 修复闭环——**100% 本地运行，零外置数据库依赖，无需外部 LLM API Key**。

<p>
  <a href="./README.md">English</a> · <strong>简体中文</strong>
</p>

<p>
  <a href="https://github.com/HesionBlack/vibelens/actions/workflows/ci.yml"><img src="https://github.com/HesionBlack/vibelens/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-emerald.svg" alt="MIT License" /></a>
  <a href="https://github.com/HesionBlack/vibelens/releases"><img src="https://img.shields.io/badge/Release-v1.0.0-blue.svg" alt="Release v1.0.0" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22.5%20(Node%2024%2B)-339933.svg" alt="Node.js 24+" />
  <img src="https://img.shields.io/badge/Local--First-SQLite%20%2B%20%E9%9B%B6%E4%BA%91%E7%AB%AF%E4%BE%9D%E8%B5%96-111827.svg" alt="Local-First" />
  <img src="https://img.shields.io/badge/Agents-Claude%20Code%20%7C%20Cursor%20%7C%20Codex%20%7C%20Antigravity-7c3aed.svg" alt="Supported AI Agents" />
</p>

</div>

---

## ✨ 界面预览

<table>
  <tr>
    <td width="50%">
      <strong>VibeCoding 6 阶段全生命周期指挥台与人类拍板中心</strong><br/>
      <img src="./docs/assets/screenshots/01-lifecycle.png" alt="VibeLens 全生命周期指挥台" />
    </td>
    <td width="50%">
      <strong>交互式四级项目状态脑图（支持用例动作 GIF 回放）</strong><br/>
      <img src="./docs/assets/screenshots/02-mindmap.png" alt="VibeLens 项目状态脑图" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>多版本 SemVer 功能演进矩阵（Feature × Version）</strong><br/>
      <img src="./docs/assets/screenshots/03-matrix.png" alt="VibeLens 多版本演进矩阵" />
    </td>
    <td width="50%">
      <strong>AI 失败聚类诊断、反“测试剧场”护栏与 Fix Packet</strong><br/>
      <img src="./docs/assets/screenshots/04-triage.png" alt="VibeLens AI 失败诊断与 Fix Packet" />
    </td>
  </tr>
</table>

---

## 🤔 为什么需要 VibeLens？

当 **Claude Code、Cursor、Codex、Antigravity** 几分钟就能改写数十个文件时，传统测试工具（TestRail、Jira Xray、静态 Allure 报告）完全跟不上 AI 研发的节奏：

| AI 研发核心痛点 | 传统测试管理工具 | **VibeLens** |
| :--- | :--- | :--- |
| **“测试剧场”与假绿风险** | 只看通过率数字，发现不了 AI 弱化断言、过度 Mock 或偷偷 `.skip` | **静态质量体检 + 人工裁决护栏**：确认 Bug 时自动向 Fix Packet 注入硬约束，禁止 AI 通过改断言糊弄通过 |
| **同一功能多版本高频迭代** | 扁平用例表直接覆盖旧预期，历史报告失真、找不到回归引入版本 | **SemVer 2.0.0 三层解耦模型**：不可变用例快照（`@v1 → @v2` Diff）、迭代角色（新增/变更/回归/废弃）与 `功能×版本` 热力矩阵 |
| **失败结果与 AI 修复割裂** | 人工来回复制堆栈、截图和日志贴给 AI | **CLI 原生 `vibelens fix-packet --format json`**：直接输出精简堆栈、断言 Diff、本地截图路径与历史失败尝试 |
| **人工同步状态负担重** | 每次迭代都要手动点页面更新进度与用例 | **免提示词全自动同步（`vibelens auto enable`）**：一键安装 Always-On 规则、Cursor `.mdc`、Git Hook、Claude Code Hook 与后台 `watch` |
| **部署运维门槛高** | 需要装 MySQL/PostgreSQL、Redis、MinIO、Docker | **100% 本地优先**：单端口 Node.js 服务（`:4310`）+ Node 24 原生 `node:sqlite`（WAL）+ 本地证据目录（`~/.vibelens/`） |

---

## 🚀 核心能力一览

### 1. VibeCoding 6 阶段全生命周期指挥台
- **6 阶段进度管道**：`01 需求定界（PRD/Spec） → 02 架构设计（ADR） → 03 任务拆解（Plan） → 04 AI 编码（Vibe Coding） → 05 测试验证（Verify） → 06 验收发布（Release）`。
- **人类关注与拍板中心（Human Action Center）**：只把真正需要人拍板的事推到面前——待确认架构/需求决策、阻塞任务、高风险待复核用例与未裁决失败聚类。
- **任务看板与项目故事线**：5 泳道 Kanban 关联功能模块、验收标准（AC）、步骤测试日志、UI 截图与 Git Commit。
- **发布与人类验收中心**：一页式交付清单、模块交付矩阵、Release Notes 与一键导出 Markdown 验收报告。

### 2. 交互式四级项目状态脑图与 GIF 执行回放
- 支持在 **全景视图 / 模块视图 / 版本视图 / 四级（领域 → 功能 → 用例）层级脑图** 之间自由切换。
- 点击任意用例节点即可查看实时状态、步骤截图与 **多帧合成 GIF 动作回放**（CLI 与浏览器端均内置纯 JS 多帧 GIF 合成引擎）。

### 3. 多版本 SemVer 2.0.0 追踪与演进矩阵
- **三层解耦模型**：稳定 `Feature / Case Key` + 不可变快照版本（`@v1 → @v2` 字段级 Diff）+ 版本测试计划（`Added / Modified / Regression / Deprecated`）。
- **Partial Run 最新有效状态聚合**：AI 修复后仅重跑失败用例（`--partial`），通过 SQLite 窗口函数精确保留本版本其余用例最新有效状态，覆盖率绝不失真。
- **跨版本 / 跨轮次 Diff**：一键定位相对上一版本的新增回归、已修复项与受代码波及的 Stale 过期用例。

### 4. ISTQB 方法论覆盖体检与可配置 AI 自动审核
- 内置 **9 类 ISTQB 测试设计方法论**（场景法 / 等价类 / 边界值 / 判定表 / 状态转换 / 成对组合 / 错误推测 / 权限安全 / 回归），强制关联 `requirementRef` 拦截 AI 脑补孤立用例。
- **系统设置可配 AI 分级自动审核策略**（稳健分级 / 极致效率 / 严格人工）：结构规范的 `P1–P3` 与未变更回归用例直接 AI 自动放行，`P0` 核心与高风险“测试剧场”告警才转人工复核。

### 5. 多环境管理、内置测试执行器与定时回归
- 支持配置 `local / dev / staging / prod` 多环境与环境变量。
- 自动探测项目测试执行器（Playwright / Vitest / Pytest），支持在页面一键触发全量测试或 **仅重跑失败用例**（带实时日志流），并支持定时回归调度（如 `every:1h`、`daily:02:00`）。

### 6. 面向本地 AI 编程工具的零门槛 CLI 与 Skill 生态
- 原生适配 **Claude Code、Cursor、OpenAI Codex CLI、Antigravity、Windsurf**。
- 全量 CLI 命令支持纯净 `--json` stdout 输出与规范退出码（`0` 通过、`2` 质量门禁阻断）。

---

## ⚡ 30 秒快速启动

### 环境要求
- **Node.js** `>= 22.5`（**推荐 Node 24+**，内置原生 `node:sqlite`，Windows/macOS/Linux 零 C++ 编译！）
- **pnpm** `>= 10`

### 1. 克隆、构建并启动

```bash
git clone https://github.com/HesionBlack/vibelens.git
cd vibelens
pnpm install
pnpm build
pnpm start
```

浏览器访问：**`http://127.0.0.1:4310`**

> 💡 **想立刻体验完整多版本界面？**  
> 在空工作区首页点击 **「加载演示数据」** 或运行 `pnpm seed`，即可导入包含 `v1.0.0 → v1.1.0 → v1.2.0` 完整数据、截图证据与 AI 修复历史的演示项目 `aurora-commerce`。

### 2. 接入你的本地 AI 编程工具（免提示词全自动同步）

```bash
# 1. 全局注册 vibelens CLI（Windows / macOS / Linux 通用）
pnpm cli:install

# 2. 进入你的业务项目目录并初始化绑定
cd /path/to/your-project
vibelens init --project my-app --name "我的 AI 项目"

# 3. 一键开启免提示词全自动同步（安装 SKILL.md、Cursor .mdc、Git Hook 与 Claude Code Hooks）
vibelens auto enable
```

---

## 🧰 高频 CLI 命令速查

```bash
# 检查本地服务、项目与版本状态
vibelens status --json

# SemVer 版本迭代管理（自动继承回归基线）
vibelens version create v1.1.0 --from v1.0.0 --branch feat/v1.1 --json
vibelens version diff v1.0.0 v1.1.0 --json

# 同步/升级用例（自动派生不可变快照 @v1 -> @v2 并运行质量体检）
vibelens case upsert --file .vibelens-cases.json --version v1.1.0 --json
vibelens case coverage --version v1.1.0 --json
vibelens case review --auto --version v1.1.0 --json

# 一键解析测试报告并自动上传截图/GIF 证据
vibelens ingest --framework playwright --report ./playwright-report.json --version v1.1.0 --json
vibelens ingest --framework vitest --report ./vitest-report.json --version v1.1.0 --partial --json
vibelens ingest --framework junit --report ./pytest-junit.xml --version v1.1.0 --json

# 后台监听测试报告目录，测试一跑完秒级自动上报
vibelens watch --version v1.1.0

# AI 失败聚类诊断与 Fix Packet 修复闭环
vibelens triage list --version v1.1.0 --json
vibelens fix-packet --version v1.1.0 --format json
vibelens fix record --version v1.1.0 --case TC-001 --commit $(git rev-parse --short HEAD) --summary "修复空指针异常" --json

# 发布质量门禁校验（通过退出码 0，阻断退出码 2）
vibelens gate check --version v1.1.0 --json
```

---

## 🛠️ 开发模式与文档

```bash
pnpm dev   # 后端 :4310 + 前端 Vite HMR :5175
pnpm test  # 运行全量单元与集成测试
```

- **English README**：[README.md](./README.md)
- **产品需求文档（PRD）**：[docs/PRD.md](./docs/PRD.md)
- **全栈技术架构与计划**：[docs/DEVELOPMENT_PLAN.md](./docs/DEVELOPMENT_PLAN.md)
- **内置 Agent Skill**：[.agents/skills/vibelens/SKILL.md](./.agents/skills/vibelens/SKILL.md)
- **更新日志**：[CHANGELOG.md](./CHANGELOG.md)
- **贡献指南**：[CONTRIBUTING.md](./CONTRIBUTING.md)

---

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源。如果 VibeLens 帮你的 VibeCoding 研发变得更透明、更可控，欢迎点个 ⭐ **Star** 支持！
